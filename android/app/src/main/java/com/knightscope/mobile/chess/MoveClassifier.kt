package com.knightscope.mobile.chess

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

data class ClassificationOutcome(
    val classification: String,
    val tags: List<String>,
    val cpLoss: Int,
    val winProbDrop: Double,
    val accuracy: Double,
    val explanation: String,
    val isCritical: Boolean,
    val bestMoveSan: String?
)

object MoveClassifier {

    private fun materialWhitePawns(fen: String): Pair<Double, Double> {
        val pos = try { ChessPosition.fromFen(fen) } catch (_: Exception) { return 0.0 to 0.0 }
        var w = 0.0
        var b = 0.0
        for (p in pos.board) {
            if (p == null) continue
            val v = when (p.type) {
                PieceType.PAWN -> 1.0
                PieceType.KNIGHT, PieceType.BISHOP -> 3.0
                PieceType.ROOK -> 5.0
                PieceType.QUEEN -> 9.0
                PieceType.KING -> 0.0
            }
            if (p.color == Color.WHITE) w += v else b += v
        }
        return w to b
    }

    fun detectSacrifice(fenBefore: String, pvUci: List<String>, color: Color): Pair<Boolean, Double> {
        if (pvUci.size < 2) return false to 0.0
        val pos = try { ChessPosition.fromFen(fenBefore) } catch (_: Exception) { return false to 0.0 }
        val start = materialWhitePawns(fenBefore)
        val base = if (color == Color.WHITE) start.first else start.second
        var maxDrop = 0.0
        val limit = minOf(pvUci.size, 12)
        for (i in 0 until limit) {
            val move = pos.moveFromUci(pvUci[i]) ?: break
            pos.makeMoveUnchecked(move)
            if (i % 2 == 1) {
                val current = materialWhitePawns(pos.fen())
                val own = if (color == Color.WHITE) current.first else current.second
                maxDrop = max(maxDrop, base - own)
            }
            if (pos.isGameOver()) break
        }
        return (maxDrop >= 1.9 - 1e-9) to maxDrop
    }

    fun legalMoveCount(fen: String): Int = try { ChessPosition.fromFen(fen).legalMoves().size } catch (_: Exception) { 0 }

    fun whiteEvalForLine(line: EngineLine, turn: Color): WhiteEval =
        EvalMath.whiteEvalFromEngine(line.scoreCp, line.mateIn, turn)

    fun classify(
        ply: Int,
        color: Color,
        san: String,
        uci: String,
        fenBefore: String,
        fenAfter: String,
        evalBefore: WhiteEval,
        evalAfter: WhiteEval,
        linesBefore: List<EngineLine>,
        bestMoveUciInput: String?
    ): ClassificationOutcome {
        val mover = color.label
        val beforeMover = EvalMath.evalToCp(EvalMath.forColor(evalBefore, color))
        val afterMover = EvalMath.evalToCp(EvalMath.forColor(evalAfter, color))
        val loss = EvalMath.cpLoss(beforeMover, afterMover)
        val drop = EvalMath.winProbabilityDrop(beforeMover, afterMover)
        val moveAccuracy = EvalMath.accuracyFromDrop(drop)
        val turn = if (fenBefore.split(Regex("\\s+")).getOrNull(1) == "b") Color.BLACK else Color.WHITE

        val sortedLines = linesBefore.sortedBy { it.multipv }
        val bestLine = sortedLines.firstOrNull()
        val secondLine = sortedLines.getOrNull(1)
        val bestMoveUci = bestLine?.pv?.firstOrNull() ?: bestMoveUciInput
        val bestMoveSan = bestLine?.pvSan?.firstOrNull() ?: bestMoveUci
        val playedIsBest = uci.equals(bestMoveUci, ignoreCase = true)
        val legalMoves = legalMoveCount(fenBefore)
        fun mateFor(eval: WhiteEval): Boolean =
            eval.mate != null && (eval.winner?.let { it == color } ?: ((eval.mate > 0) == (color == Color.WHITE)))
        val beforeMateFor = mateFor(evalBefore)
        val afterMateFor = mateFor(evalAfter)

        val secondMoverCp = secondLine?.let {
            val w = whiteEvalForLine(it, turn)
            EvalMath.evalToCp(EvalMath.forColor(w, color))
        }
        val candidateGap = secondMoverCp?.let { max(0, afterMover - it) }
        val tags = ArrayList<String>()
        var classification: String
        var explanation: String

        val onlyMove = candidateGap != null && candidateGap >= 150

        if (legalMoves <= 1) {
            classification = MoveClass.FORCED
            tags.add("only_legal_move")
            explanation = "$san was the only legal move. There was no alternative to compare against."
        } else {
            val isMissedWin = (beforeMover >= 200 && afterMover < 100 && loss >= 80) ||
                (beforeMateFor && !afterMateFor && afterMover < 250 && drop >= 10)
            val isMissedOpportunity = beforeMover >= 80 && beforeMover < 200 && afterMover < 60 && loss >= 55

            if (isMissedWin) {
                classification = MoveClass.MISSED_WIN
                tags.add("missed_win")
                if (beforeMateFor) tags.add("missed_mate")
                explanation = "$san lets a winning position slip. Before the move $mover had ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))}; afterwards the evaluation was ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}. ${bestMoveSan ?: "The engine move"} kept the win."
            } else if (isMissedOpportunity) {
                classification = MoveClass.MISSED_OPPORTUNITY
                tags.add("missed_opportunity")
                explanation = "$san misses the chance to take a clear advantage. The position offered ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))}, but $san leaves only ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}. ${bestMoveSan ?: "The engine move"} was the way to press."
            } else {
                var sacrifice = false to 0.0
                if (playedIsBest && bestLine != null) {
                    sacrifice = detectSacrifice(fenBefore, bestLine.pv, color)
                }
                val soundSacrifice = sacrifice.first && playedIsBest && loss <= 20 && afterMover >= 100 &&
                    (beforeMover < 400 || beforeMateFor) &&
                    (candidateGap == null || candidateGap >= 80 || afterMover - beforeMover >= 70)
                if (soundSacrifice) {
                    classification = MoveClass.BRILLIANT
                    tags.add("sacrifice")
                    if (onlyMove) tags.add("only_move")
                    val dropStr = String.format(java.util.Locale.US, "%.1f", sacrifice.second)
                    explanation = "$san is a sound sacrifice. $mover gives up roughly $dropStr pawns of material, yet the engine still evaluates the position at ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))} for $mover."
                } else {
                    val uniqueOnlyMove = playedIsBest && secondMoverCp != null && candidateGap != null &&
                        candidateGap >= 150 &&
                        (beforeMover >= 150 || (beforeMover >= -80 && secondMoverCp <= beforeMover - 150))
                    val deliversMate = playedIsBest && afterMateFor && !beforeMateFor && (secondMoverCp == null || secondMoverCp < 8000)
                    if (playedIsBest && loss <= 20 && (uniqueOnlyMove || deliversMate)) {
                        classification = MoveClass.GREAT
                        tags.add("only_move")
                        explanation = "$san is the engine's top choice and clearly the strongest move in the position" +
                            (if (secondMoverCp != null && candidateGap != null) " — the next-best candidate is about $candidateGap centipawns worse" else "") +
                            ". It evaluates at ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))} for $mover."
                    } else if (playedIsBest) {
                        classification = MoveClass.BEST
                        explanation = "$san matches the engine's top choice. The position evaluates at ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))} for $mover."
                    } else {
                        val beforeNotLosing = beforeMover >= -80
                        val afterLosing = afterMover <= -300
                        val dominantBefore = beforeMover >= 500
                        val dominantAfter = afterMover >= 400
                        val hopelessBefore = beforeMover <= -600
                        val hopelessAfter = afterMover <= -500
                        val lowStakes = (dominantBefore && dominantAfter) || (hopelessBefore && hopelessAfter)
                        val blunderByVolume = loss >= 300 && drop >= 12
                        val blunderBySwing = drop >= 25
                        val blunderByCollapse = beforeNotLosing && afterLosing && loss >= 150
                        val isBlunder = !lowStakes && (blunderByVolume || blunderBySwing || blunderByCollapse)
                        val isMistake = !lowStakes && !isBlunder && ((loss >= 120 && drop >= 6) || drop >= 12)
                        val isInaccuracy = !lowStakes && !isBlunder && !isMistake && ((loss >= 50 && drop >= 3) || drop >= 5)
                        val dropStr = String.format(java.util.Locale.US, "%.1f", drop)
                        if (isBlunder) {
                            classification = MoveClass.BLUNDER
                            tags.add("blunder")
                            if (beforeNotLosing && afterLosing) tags.add("missed_draw")
                            explanation = "$san is a blunder. It costs $loss centipawns and $dropStr percentage points of expected score, swinging the evaluation from ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))} to ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))} for $mover. The engine preferred ${bestMoveSan ?: "another move"}."
                        } else if (isMistake) {
                            classification = MoveClass.MISTAKE
                            tags.add("mistake")
                            explanation = "$san is a mistake. $mover loses $loss centipawns and $dropStr% expected score. ${bestMoveSan ?: "The engine move"} would have kept ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))} for $mover; $san leaves ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}."
                        } else if (isInaccuracy) {
                            classification = MoveClass.INACCURACY
                            tags.add("inaccuracy")
                            explanation = "$san is a small but meaningful concession: $loss centipawns and $dropStr% expected score. The engine preferred ${bestMoveSan ?: "another move"}, keeping ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))} for $mover instead of ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}."
                        } else if (loss <= 25) {
                            classification = MoveClass.EXCELLENT
                            explanation = "$san is nearly as strong as the engine's first choice, ${bestMoveSan ?: "the engine move"}. It gives up only $loss centipawns and keeps ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))} for $mover."
                        } else {
                            classification = MoveClass.GOOD
                            explanation = when {
                                afterMover <= -500 -> "$san is a reasonable move in a difficult position. $mover was already much worse; the evaluation moved from ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))} to ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}, without changing the likely result."
                                dominantBefore && dominantAfter -> "$san is a good move. $mover stays comfortably winning: the evaluation moved from ${EvalMath.formatEval(EvalMath.forColor(evalBefore, color))} to ${EvalMath.formatEval(EvalMath.forColor(evalAfter, color))}, but the result is not in doubt."
                                else -> "$san is a reasonable move. The evaluation stays close to the engine's line, though the engine preferred ${bestMoveSan ?: "another move"}."
                            }
                        }
                    }
                }
            }
        }

        if ((classification == MoveClass.MISTAKE || classification == MoveClass.BLUNDER) && bestLine != null) {
            val w = whiteEvalForLine(bestLine, turn)
            val mateForMover = w.mate != null && w.winner == color
            if (mateForMover && !explanation.contains("forced mate")) {
                explanation += " ${bestMoveSan ?: "The top line"} led to a forced mate for $mover."
            }
        }
        val isCritical = classification == MoveClass.BLUNDER || classification == MoveClass.MISTAKE ||
            classification == MoveClass.MISSED_WIN || classification == MoveClass.MISSED_OPPORTUNITY ||
            drop >= 6 || tags.contains("missed_draw")
        return ClassificationOutcome(
            classification = classification,
            tags = tags,
            cpLoss = loss,
            winProbDrop = drop,
            accuracy = moveAccuracy,
            explanation = explanation,
            isCritical = isCritical,
            bestMoveSan = bestMoveSan
        )
    }

    fun computeStats(moves: List<MoveAnalysis>, color: Color): PlayerStats {
        val own = moves.filter { it.colorEnum == color }
        if (own.isEmpty()) return PlayerStats()
        val counts = LinkedHashMap<String, Int>()
        for (id in MoveClass.order) {
            val n = own.count { it.classification == id }
            if (n > 0) counts[id] = n
        }
        return PlayerStats(
            moveCount = own.size,
            accuracy = own.map { it.accuracy }.average(),
            averageCpLoss = own.map { it.cpLoss.toDouble() }.average(),
            counts = counts
        )
    }

    fun formatWhiteEval(eval: WhiteEval): String = EvalMath.formatEval(eval)
    fun formatAccuracy(value: Double): String = if (value <= 0.0) "—" else String.format(java.util.Locale.US, "%.1f", value)
    fun formatSigned(value: Int): String = if (value > 0) "+$value" else value.toString()
}
