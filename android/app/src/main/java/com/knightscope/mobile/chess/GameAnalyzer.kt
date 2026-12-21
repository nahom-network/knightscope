package com.knightscope.mobile.chess

class GameAnalyzer(
    private val engine: ChessEngine = ChessEngine(),
    private val openingBook: OpeningBook = OpeningBook.EMPTY
) {
    fun analyze(
        game: GameData,
        preset: AnalysisPreset = AnalysisPreset.NORMAL,
        seed: AnalysisRecord? = null,
        onProgress: (Double, String, AnalysisRecord) -> Unit = { _, _, _ -> },
        shouldStop: () -> Boolean = { false }
    ): AnalysisRecord {
        val created = System.currentTimeMillis()
        val started = System.nanoTime()
        val fens = game.fens()
        val total = fens.size + 1
        val positions = ArrayList<PositionAnalysis>(fens.size)
        val reusable = if (seed != null && seed.preset == preset.key) seed.positions.associateBy { it.ply } else emptyMap()
        val options = EngineOptions(depth = preset.depth, movetimeMs = preset.movetimeMs, multiPv = preset.multiPv)
        var cancelled = false

        fun partial(status: String, stage: String, progress: Double, moves: List<MoveAnalysis> = emptyList(), error: String? = null): AnalysisRecord {
            val now = System.currentTimeMillis()
            val opening = openingBook.detect(game.uciMoves, game.sanMoves, game.eco, game.opening)
            return AnalysisRecord(
                gameId = game.id,
                status = status,
                progress = progress,
                stage = stage,
                preset = preset.key,
                positions = positions.toList(),
                moves = moves,
                white = MoveClassifier.computeStats(moves, Color.WHITE),
                black = MoveClassifier.computeStats(moves, Color.BLACK),
                opening = opening?.let { OpeningInfo(it.eco, it.name, it.variation, it.moves) },
                criticalMoments = moves.filter { it.isCritical }.map { it.ply },
                createdAt = created,
                updatedAt = now,
                durationMs = (System.nanoTime() - started) / 1_000_000L,
                error = error
            )
        }

        // Stage 1: evaluate every position.
        for (ply in 0 until fens.size) {
            if (shouldStop()) { cancelled = true; break }
            val fen = fens[ply]
            val cached = reusable[ply]
            if (cached != null && cached.fen == fen) {
                positions.add(cached)
            } else {
                val pos = try { ChessPosition.fromFen(fen) } catch (e: Exception) {
                    val failed = partial("error", "Invalid position at ply $ply", positions.size.toDouble() / total, error = e.message)
                    return failed
                }
                val result = engine.analyzePosition(pos, options, shouldStop = shouldStop)
                if (shouldStop()) { cancelled = true; break }
                val evalWhite = if (result.terminal == "checkmate" || result.terminal == "stalemate" || result.terminal == "draw") {
                    EvalMath.whiteEvalFromEngine(result.scoreCp, result.mateIn, pos.turn)
                } else EvalMath.whiteEvalFromEngine(result.scoreCp, result.mateIn, pos.turn)
                val bestUci = result.bestMoveUci
                val bestSan = if (bestUci != null) {
                    try { pos.moveFromUci(bestUci)?.let { pos.moveToSan(it) } } catch (_: Exception) { null }
                } else null
                positions.add(
                    PositionAnalysis(
                        ply = ply,
                        fen = fen,
                        turn = if (pos.turn == Color.WHITE) "w" else "b",
                        depth = result.depth,
                        bestMoveUci = bestUci,
                        bestMoveSan = bestSan,
                        evalWhite = evalWhite,
                        lines = result.lines,
                        nodes = result.nodes,
                        timeMs = result.timeMs,
                        terminal = result.terminal
                    )
                )
            }
            val progress = 0.1 + 0.75 * (positions.size.toDouble() / fens.size)
            onProgress(progress, "Evaluating position ${ply + 1} of ${fens.size}", partial("running", "Evaluating ${ply + 1}/${fens.size}", progress))
        }

        if (cancelled) {
            val rec = partial("cancelled", "Analysis stopped — partial positions saved", positions.size.toDouble() / total)
            return rec
        }

        // Stage 2: classify each played move.
        val moveAnalyses = ArrayList<MoveAnalysis>(game.moves.size)
        for (i in game.moves.indices) {
            if (shouldStop()) { cancelled = true; break }
            val rec = game.moves[i]
            val before = positions.getOrNull(i)
            val after = positions.getOrNull(i + 1)
            if (before == null || after == null) break
            val color = rec.colorEnum
            val outcome = MoveClassifier.classify(
                ply = i,
                color = color,
                san = rec.san,
                uci = rec.uci,
                fenBefore = rec.fenBefore,
                fenAfter = rec.fenAfter,
                evalBefore = before.evalWhite,
                evalAfter = after.evalWhite,
                linesBefore = before.lines,
                bestMoveUciInput = before.bestMoveUci
            )
            moveAnalyses.add(
                MoveAnalysis(
                    ply = i,
                    moveNumber = rec.moveNumber,
                    color = rec.color,
                    san = rec.san,
                    uci = rec.uci,
                    fenBefore = rec.fenBefore,
                    fenAfter = rec.fenAfter,
                    evalBefore = before.evalWhite,
                    evalAfter = after.evalWhite,
                    classification = outcome.classification,
                    tags = outcome.tags,
                    cpLoss = outcome.cpLoss,
                    winProbDrop = outcome.winProbDrop,
                    accuracy = outcome.accuracy,
                    explanation = outcome.explanation,
                    isCritical = outcome.isCritical,
                    bestMoveSan = outcome.bestMoveSan,
                    bestMoveUci = before.bestMoveUci,
                    bestLineSan = before.lines.firstOrNull()?.pvSan ?: emptyList()
                )
            )
            val progress = 0.86 + 0.12 * ((i + 1).toDouble() / game.moves.size)
            onProgress(progress, "Classifying move ${i + 1} of ${game.moves.size}", partial("running", "Classifying moves", progress, moveAnalyses.toList()))
        }

        if (cancelled) {
            return partial("cancelled", "Analysis stopped — partial review saved", 0.99, moveAnalyses.toList())
        }
        val final = partial("complete", "Review complete", 1.0, moveAnalyses.toList())
        onProgress(1.0, "Review complete", final)
        return final
    }
}
