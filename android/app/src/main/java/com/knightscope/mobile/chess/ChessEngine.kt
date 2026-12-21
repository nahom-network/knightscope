package com.knightscope.mobile.chess

import kotlin.math.abs

/**
 * Built-in, fully offline chess engine.
 *
 * It is a classic alpha-beta negamax searcher with iterative deepening, quiescence,
 * MVV-LVA / killer / history move ordering, piece-square evaluation and MultiPV root
 * reporting. It is not Stockfish, but it is a genuine search engine that runs entirely
 * on-device with no network, native libraries or WASM.
 */
class ChessEngine {

    private companion object {
        const val INF = 1_000_000
        const val MATE = 100_000
        const val MAX_PLY = 96
        const val MATE_THRESHOLD = MATE - 1000
    }

    data class Progress(val depth: Int, val bestMoveUci: String?, val scoreCp: Int?, val mateIn: Int?, val lines: List<EngineLine>, val nodes: Long)

    private class SearchState(val maxDepth: Int, val deadlineNanos: Long, val shouldStop: () -> Boolean) {
        var nodes = 0L
        var stopped = false
        var nextTimeCheck = 0L
        val startNanos = System.nanoTime()
        val pvTable = Array(MAX_PLY) { IntArray(MAX_PLY) }
        val pvLength = IntArray(MAX_PLY)
        val killers = Array(MAX_PLY) { arrayOfNulls<Move>(2) }
        val history = IntArray(64 * 64)
    }

    fun analyze(
        fen: String,
        options: EngineOptions = EngineOptions(),
        onProgress: ((Progress) -> Unit)? = null,
        shouldStop: () -> Boolean = { false }
    ): EngineResult {
        val start = System.nanoTime()
        val pos = try { ChessPosition.fromFen(fen) } catch (e: Exception) {
            return EngineResult(completed = false, terminal = "invalid_fen")
        }
        return analyzePosition(pos, options, onProgress, shouldStop, start)
    }

    fun analyzePosition(
        pos: ChessPosition,
        options: EngineOptions = EngineOptions(),
        onProgress: ((Progress) -> Unit)? = null,
        shouldStop: () -> Boolean = { false },
        startNanos: Long = System.nanoTime()
    ): EngineResult {
        val legal = pos.legalMoves()
        if (legal.isEmpty()) {
            val terminal = if (pos.isInCheck()) "checkmate" else "stalemate"
            return EngineResult(
                bestMoveUci = null,
                scoreCp = if (terminal == "stalemate") 0 else null,
                mateIn = if (terminal == "checkmate") 0 else null,
                depth = 0,
                lines = emptyList(),
                nodes = 0,
                timeMs = elapsedMs(startNanos),
                completed = true,
                terminal = terminal
            )
        }
        if (pos.isInsufficientMaterial() || pos.halfmoveClock >= 100) {
            return EngineResult(scoreCp = 0, depth = 0, timeMs = elapsedMs(startNanos), terminal = "draw", completed = true)
        }

        val depthLimit = options.depth.coerceIn(1, 12)
        val movetime = options.movetimeMs.coerceAtLeast(20)
        val deadline = startNanos + movetime * 1_000_000L
        val multiPv = options.multiPv.coerceIn(1, 6)
        val state = SearchState(depthLimit, deadline, shouldStop)

        // Root moves remain stable between iterations; reorder each iteration by score.
        var rootMoves: List<Move> = orderRootMoves(legal, pos)
        var bestLines: List<EngineLine> = emptyList()
        var bestResult = EngineResult(completed = true)
        var lastCompletedDepth = 0
        var completedAll = true

        for (depth in 1..depthLimit) {
            if (timeUp(state)) { completedAll = false; break }
            val pvForMove = HashMap<Move, List<String>>()
            val iteration = ArrayList<Pair<Move, Int>>(rootMoves.size)
            for (move in rootMoves) {
                if (timeUp(state)) { state.stopped = true; break }
                state.pvLength[0] = 0
                pos.makeMoveUnchecked(move)
                // Skip pseudo-legal moves that leave our own king in check.
                val mover = pos.turn.opposite()
                val king = pos.kingSquare(mover)
                if (king < 0 || pos.isSquareAttacked(king, pos.turn)) {
                    pos.undoMoveUnchecked()
                    continue
                }
                val score = -negamax(pos, 1, depth - 1, -INF, INF, state)
                val pv = ArrayList<String>()
                pv.add(move.uci())
                val childLen = state.pvLength[1]
                for (i in 0 until childLen) {
                    val m = state.pvTable[1][i]
                    pv.add(Move(m ushr 12 and 63, m ushr 6 and 63, promotionOf(m and 7)).uci())
                }
                pos.undoMoveUnchecked()
                if (state.stopped) break
                iteration.add(move to score)
                pvForMove[move] = pv
            }
            val completeIteration = !state.stopped && iteration.size == rootMoves.size
            if (!completeIteration) {
                completedAll = false
                // Discard an unfinished iteration if we already have a completed depth.
                if (lastCompletedDepth > 0 || iteration.isEmpty()) break
            }
            if (iteration.isEmpty()) break
            val sorted = iteration.sortedByDescending { it.second }
            val lines = sorted.take(multiPv).mapIndexed { idx, (move, score) ->
                val l = pvForMove[move] ?: listOf(move.uci())
                val mateIn = mateInFromScore(score)
                EngineLine(
                    multipv = idx + 1,
                    scoreCp = if (mateIn == null) score else null,
                    mateIn = mateIn,
                    depth = depth,
                    pv = l,
                    pvSan = pvToSan(pos.fen(), l)
                )
            }
            rootMoves = sorted.map { it.first }
            bestLines = lines
            lastCompletedDepth = depth
            val top = lines.first()
            bestResult = EngineResult(
                bestMoveUci = top.pv.firstOrNull(),
                scoreCp = top.scoreCp,
                mateIn = top.mateIn,
                depth = depth,
                pv = top.pv,
                pvSan = top.pvSan,
                lines = lines,
                nodes = state.nodes,
                timeMs = elapsedMs(startNanos),
                completed = true
            )
            onProgress?.invoke(Progress(depth, top.pv.firstOrNull(), top.scoreCp, top.mateIn, lines, state.nodes))
            if (!state.stopped && state.shouldStop()) { state.stopped = true; completedAll = false }
            if (state.stopped) { completedAll = false; break }
            // A forced mate found at this depth will not improve meaningfully; still allow one extra check if time.
            if (bestResult.mateIn != null && abs(bestResult.mateIn) <= 2) break
        }

        if (bestLines.isEmpty()) {
            // Time ran out before depth 1 completed; fall back to first legal move.
            val fallback = legal.first()
            val line = EngineLine(multipv = 1, scoreCp = 0, depth = 0, pv = listOf(fallback.uci()), pvSan = listOf(fallback.uci()))
            return EngineResult(
                bestMoveUci = fallback.uci(),
                scoreCp = 0,
                depth = 0,
                pv = line.pv,
                pvSan = line.pvSan,
                lines = listOf(line),
                nodes = state.nodes,
                timeMs = elapsedMs(startNanos),
                completed = false
            )
        }
        return bestResult.copy(
            depth = lastCompletedDepth,
            nodes = state.nodes,
            timeMs = elapsedMs(startNanos),
            completed = completedAll && !state.stopped && !state.shouldStop()
        )
    }

    private fun elapsedMs(start: Long): Long = (System.nanoTime() - start) / 1_000_000L

    private fun timeUp(state: SearchState): Boolean {
        if (state.stopped) return true
        if (state.shouldStop() || System.nanoTime() >= state.deadlineNanos) {
            state.stopped = true
            return true
        }
        return false
    }

    private fun mateInFromScore(score: Int): Int? {
        if (score > MATE_THRESHOLD) return (MATE - score + 1) / 2
        if (score < -MATE_THRESHOLD) return -((MATE + score + 1) / 2)
        return null
    }

    private fun promotionOf(code: Int): PieceType? = when (code) {
        1 -> PieceType.KNIGHT
        2 -> PieceType.BISHOP
        3 -> PieceType.ROOK
        4 -> PieceType.QUEEN
        else -> null
    }

    private fun promotionCode(type: PieceType?): Int = when (type) {
        PieceType.KNIGHT -> 1
        PieceType.BISHOP -> 2
        PieceType.ROOK -> 3
        PieceType.QUEEN -> 4
        else -> 0
    }

    private fun encodeMove(m: Move): Int =
        (m.from shl 12) or (m.to shl 6) or promotionCode(m.promotion)

    private fun decodeMove(code: Int): Move =
        Move(code ushr 12 and 63, code ushr 6 and 63, promotionOf(code and 7), if (promotionOf(code and 7) != null) MoveFlag.PROMOTION else MoveFlag.NORMAL)

    private fun orderRootMoves(moves: List<Move>, pos: ChessPosition): List<Move> {
        return moves.sortedWith(
            compareByDescending<Move> { if (pos.pieceAt(it.to) != null || it.flag == MoveFlag.EN_PASSANT) 1000 + (pos.pieceAt(it.to)?.type?.points ?: 1) * 10 - (pos.pieceAt(it.from)?.type?.points ?: 0) else 0 }
                .thenByDescending { it.promotion?.points ?: 0 }
                .thenBy { if (it.flag == MoveFlag.KING_CASTLE || it.flag == MoveFlag.QUEEN_CASTLE) -1 else 0 }
        )
    }

    private fun negamax(pos: ChessPosition, ply: Int, depthIn: Int, alphaIn: Int, beta: Int, state: SearchState): Int {
        if (state.nodes >= state.nextTimeCheck) {
            state.nextTimeCheck = state.nodes + 512L
            if (state.shouldStop() || System.nanoTime() >= state.deadlineNanos) {
                state.stopped = true
                return 0
            }
        }
        if (state.stopped) return 0
        state.nodes++
        state.pvLength[ply] = 0
        if (ply >= MAX_PLY - 2) return evaluateForSideToMove(pos)
        if (depthIn <= 0) return quiescence(pos, ply, alphaIn, beta, state)

        var depth = depthIn
        val inCheck = pos.isInCheck()
        if (inCheck && ply < 40) depth += 1 // check extension

        val moves = orderedMoves(pos, ply, state, false)
        var legalCount = 0
        var bestScore = -INF
        var alpha = alphaIn

        for (m in moves) {
            pos.makeMoveUnchecked(m)
            val mover = pos.turn.opposite()
            val king = pos.kingSquare(mover)
            if (king < 0 || pos.isSquareAttacked(king, pos.turn)) {
                pos.undoMoveUnchecked()
                continue
            }
            legalCount++
            val score = -negamax(pos, ply + 1, depth - 1, -beta, -alpha, state)
            pos.undoMoveUnchecked()
            if (state.stopped) return 0
            if (score > bestScore) bestScore = score
            if (score > alpha) {
                alpha = score
                updatePv(ply, m, state)
            }
            if (alpha >= beta) {
                recordBetaCutoff(m, ply, state)
                break
            }
        }
        if (legalCount == 0) return if (inCheck) -MATE + ply else 0
        return bestScore
    }

    private fun quiescence(pos: ChessPosition, ply: Int, alphaIn: Int, beta: Int, state: SearchState): Int {
        if (state.stopped) return 0
        if (state.nodes >= state.nextTimeCheck) {
            state.nextTimeCheck = state.nodes + 512L
            if (state.shouldStop() || System.nanoTime() >= state.deadlineNanos) {
                state.stopped = true
                return 0
            }
        }
        state.nodes++
        state.pvLength[ply] = 0
        if (ply >= MAX_PLY - 2) return evaluateForSideToMove(pos)
        val inCheck = pos.isInCheck()
        var alpha = alphaIn
        if (!inCheck) {
            val standPat = evaluateForSideToMove(pos)
            if (standPat >= beta) return beta
            if (standPat > alpha) alpha = standPat
        }
        val moves = orderedMoves(pos, ply, state, !inCheck)
        var legalCount = 0
        for (m in moves) {
            pos.makeMoveUnchecked(m)
            val mover = pos.turn.opposite()
            val king = pos.kingSquare(mover)
            if (king < 0 || pos.isSquareAttacked(king, pos.turn)) {
                pos.undoMoveUnchecked()
                continue
            }
            legalCount++
            val score = -quiescence(pos, ply + 1, -beta, -alpha, state)
            pos.undoMoveUnchecked()
            if (state.stopped) return 0
            if (score >= beta) return beta
            if (score > alpha) alpha = score
        }
        if (inCheck && legalCount == 0) return -MATE + ply
        return alpha
    }

    private fun updatePv(ply: Int, move: Move, state: SearchState) {
        state.pvTable[ply][0] = encodeMove(move)
        val childLen = state.pvLength[ply + 1].coerceAtMost(MAX_PLY - 1)
        state.pvLength[ply] = 1 + childLen
        for (i in 0 until childLen) state.pvTable[ply][i + 1] = state.pvTable[ply + 1][i]
    }

    private fun recordBetaCutoff(move: Move, ply: Int, state: SearchState) {
        val quiet = !move.isCaptureFlag
        if (quiet) {
            val slot0 = state.killers[ply][0]
            if (slot0 == null || slot0.uci() != move.uci()) {
                state.killers[ply][1] = slot0
                state.killers[ply][0] = move
            }
            val idx = move.from * 64 + move.to
            state.history[idx] = minOf(state.history[idx] + 1, 16_000)
        }
    }

    private fun orderedMoves(pos: ChessPosition, ply: Int, state: SearchState, capturesOnly: Boolean): List<Move> {
        val pseudo = pos.pseudoLegalMoves(capturesOnly)
        val scored = ArrayList<Pair<Move, Int>>(pseudo.size)
        val k0 = state.killers[ply][0]
        val k1 = state.killers[ply][1]
        for (m in pseudo) {
            val attacker = pos.pieceAt(m.from)?.type?.points ?: 0
            val victim = pos.pieceAt(m.to)?.type?.points
            var score: Int
            if (victim != null || m.flag == MoveFlag.EN_PASSANT) {
                val v = if (m.flag == MoveFlag.EN_PASSANT) 1 else victim ?: 0
                score = 100_000 + v * 100 - attacker
            } else if (m.promotion != null) {
                score = 90_000 + m.promotion.points * 100
            } else {
                val base = state.history[m.from * 64 + m.to]
                score = when {
                    k0 != null && k0.from == m.from && k0.to == m.to -> 80_000
                    k1 != null && k1.from == m.from && k1.to == m.to -> 79_000
                    else -> base
                }
            }
            scored.add(m to score)
        }
        scored.sortByDescending { it.second }
        return scored.map { it.first }
    }

    // ---- Evaluation ----

    private val pieceValue = intArrayOf(100, 320, 330, 500, 900, 0)

    // Tables are indexed a1=0 .. h8=63, written from White's perspective (rank 1 first).
    private val pawnPst = intArrayOf(
        0, 0, 0, 0, 0, 0, 0, 0,
        5, 10, 10, -20, -20, 10, 10, 5,
        5, -5, -10, 0, 0, -10, -5, 5,
        0, 0, 0, 20, 20, 0, 0, 0,
        5, 5, 10, 25, 25, 10, 5, 5,
        10, 10, 20, 30, 30, 20, 10, 10,
        50, 50, 50, 50, 50, 50, 50, 50,
        0, 0, 0, 0, 0, 0, 0, 0
    )
    private val knightPst = intArrayOf(
        -50, -40, -30, -30, -30, -30, -40, -50,
        -40, -20, 0, 5, 5, 0, -20, -40,
        -30, 5, 10, 15, 15, 10, 5, -30,
        -30, 0, 15, 20, 20, 15, 0, -30,
        -30, 5, 15, 20, 20, 15, 5, -30,
        -30, 0, 10, 15, 15, 10, 0, -30,
        -40, -20, 0, 0, 0, 0, -20, -40,
        -50, -40, -30, -30, -30, -30, -40, -50
    )
    private val bishopPst = intArrayOf(
        -20, -10, -10, -10, -10, -10, -10, -20,
        -10, 5, 0, 0, 0, 0, 5, -10,
        -10, 10, 10, 10, 10, 10, 10, -10,
        -10, 0, 10, 10, 10, 10, 0, -10,
        -10, 5, 5, 10, 10, 5, 5, -10,
        -10, 0, 5, 10, 10, 5, 0, -10,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -20, -10, -10, -10, -10, -10, -10, -20
    )
    private val rookPst = intArrayOf(
        0, 0, 0, 5, 5, 0, 0, 0,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        -5, 0, 0, 0, 0, 0, 0, -5,
        5, 10, 10, 10, 10, 10, 10, 5,
        0, 0, 0, 0, 0, 0, 0, 0
    )
    private val queenPst = intArrayOf(
        -20, -10, -10, -5, -5, -10, -10, -20,
        -10, 0, 5, 0, 0, 0, 0, -10,
        -10, 5, 5, 5, 5, 5, 0, -10,
        0, 0, 5, 5, 5, 5, 0, -5,
        -5, 0, 5, 5, 5, 5, 0, -5,
        -10, 0, 5, 5, 5, 5, 0, -10,
        -10, 0, 0, 0, 0, 0, 0, -10,
        -20, -10, -10, -5, -5, -10, -10, -20
    )
    private val kingMidPst = intArrayOf(
        20, 30, 10, 0, 0, 10, 30, 20,
        20, 20, 0, 0, 0, 0, 20, 20,
        -10, -20, -20, -20, -20, -20, -20, -10,
        -20, -30, -30, -40, -40, -30, -30, -20,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30,
        -30, -40, -40, -50, -50, -40, -40, -30
    )
    private val kingEndPst = intArrayOf(
        -50, -30, -30, -30, -30, -30, -30, -50,
        -30, -30, 0, 0, 0, 0, -30, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 30, 40, 40, 30, -10, -30,
        -30, -10, 20, 30, 30, 20, -10, -30,
        -30, -20, -10, 0, 0, -10, -20, -30,
        -50, -40, -30, -20, -20, -30, -40, -50
    )

    private fun evaluateForSideToMove(pos: ChessPosition): Int {
        val white = evaluateWhite(pos)
        return if (pos.turn == Color.WHITE) white else -white
    }

    private fun evaluateWhite(pos: ChessPosition): Int {
        var material = 0
        var score = 0
        var phaseMaterial = 0
        var whiteBishops = 0
        var blackBishops = 0
        val whitePawnFiles = IntArray(8)
        val blackPawnFiles = IntArray(8)
        val whitePawns = IntArray(8) { -1 }
        val blackPawns = IntArray(8) { -1 }

        for (sq in 0 until 64) {
            val p = pos.board[sq] ?: continue
            val white = p.color == Color.WHITE
            val idx = p.type.ordinal
            val sign = if (white) 1 else -1
            material += pieceValue[idx] * sign
            if (p.type != PieceType.KING && p.type != PieceType.PAWN) phaseMaterial += pieceValue[idx]
            if (p.type == PieceType.BISHOP) { if (white) whiteBishops++ else blackBishops++ }
            val tableSq = if (white) sq else sq xor 56
            when (p.type) {
                PieceType.PAWN -> {
                    score += pawnPst[tableSq] * sign
                    val f = fileOf(sq)
                    if (white) { whitePawnFiles[f]++; if (rankOf(sq) > whitePawns[f]) whitePawns[f] = rankOf(sq) }
                    else { blackPawnFiles[f]++; val r = 7 - rankOf(sq); if (r > blackPawns[f]) blackPawns[f] = r }
                }
                PieceType.KNIGHT -> score += knightPst[tableSq] * sign
                PieceType.BISHOP -> score += bishopPst[tableSq] * sign
                PieceType.ROOK -> score += rookPst[tableSq] * sign
                PieceType.QUEEN -> score += queenPst[tableSq] * sign
                PieceType.KING -> score += 0 // added below with phase
            }
        }
        // King placement with phase interpolation.
        val endgame = phaseMaterial <= 1300
        for (sq in 0 until 64) {
            val p = pos.board[sq] ?: continue
            if (p.type != PieceType.KING) continue
            val white = p.color == Color.WHITE
            val tableSq = if (white) sq else sq xor 56
            val value = if (endgame) kingEndPst[tableSq]
            else (kingMidPst[tableSq] * 7 + kingEndPst[tableSq]) / 8
            score += value * if (white) 1 else -1
        }

        // Bishop pair
        if (whiteBishops >= 2) score += 28
        if (blackBishops >= 2) score -= 28

        // Pawn structure: doubled, isolated, passed.
        for (f in 0..7) {
            if (whitePawnFiles[f] > 1) score -= 12 * (whitePawnFiles[f] - 1)
            if (blackPawnFiles[f] > 1) score += 12 * (blackPawnFiles[f] - 1)
            val wIso = whitePawnFiles[f] > 0 && (f == 0 || whitePawnFiles[f - 1] == 0) && (f == 7 || whitePawnFiles[f + 1] == 0)
            val bIso = blackPawnFiles[f] > 0 && (f == 0 || blackPawnFiles[f - 1] == 0) && (f == 7 || blackPawnFiles[f + 1] == 0)
            if (wIso) score -= 14
            if (bIso) score += 14
            if (whitePawns[f] >= 0) {
                var blocked = false
                for (df in -1..1) {
                    val nf = f + df
                    if (nf in 0..7 && blackPawnFiles[nf] > 0 && blackPawns[nf] > whitePawns[f]) blocked = true
                }
                if (!blocked) score += 8 + whitePawns[f] * 8
            }
            if (blackPawns[f] >= 0) {
                var blocked = false
                for (df in -1..1) {
                    val nf = f + df
                    if (nf in 0..7 && whitePawnFiles[nf] > 0 && whitePawns[nf] > blackPawns[f]) blocked = true
                }
                if (!blocked) score -= 8 + blackPawns[f] * 8
            }
        }

        // Small tempo bonus
        if (pos.turn == Color.WHITE) score += 8 else score -= 8
        return material + score
    }
}
