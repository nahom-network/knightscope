package com.knightscope.mobile.chess

import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.tanh

enum class BotLevel(val label: String, val tagline: String, val depth: Int, val movetimeMs: Long, val skill: Int) {
    BEGINNER("Beginner", "Makes loose moves you can punish", 2, 250, 2),
    CLUB("Club", "Solid tactical practice", 3, 550, 9),
    STRONG("Strong", "Punishes every slip", 4, 950, 17)
}

data class EngineOptions(
    val depth: Int = 4,
    val movetimeMs: Long = 1_200,
    val multiPv: Int = 1,
    val skill: Int = 20
)

@Serializable
data class EngineLine(
    val multipv: Int = 1,
    val scoreCp: Int? = null,
    val mateIn: Int? = null,
    val depth: Int = 0,
    val pv: List<String> = emptyList(),
    val pvSan: List<String> = emptyList()
)

data class EngineResult(
    val bestMoveUci: String? = null,
    val scoreCp: Int? = null,
    val mateIn: Int? = null,
    val depth: Int = 0,
    val pv: List<String> = emptyList(),
    val pvSan: List<String> = emptyList(),
    val lines: List<EngineLine> = emptyList(),
    val nodes: Long = 0,
    val timeMs: Long = 0,
    val completed: Boolean = true,
    val terminal: String? = null
)

/** White point-of-view evaluation used by analysis and UI. */
@Serializable
data class WhiteEval(
    val cp: Int? = null,
    val mate: Int? = null,
    val winner: Color? = null
) {
    val isMate: Boolean get() = mate != null && winner != null && winner != Color.WHITE && winner != Color.BLACK
    fun whiteCp(): Int {
        mate?.let { m ->
            if (m == 0) return 0
            winner?.let { w -> return if (w == Color.WHITE) 9000 - abs(m) * 10 else -9000 + abs(m) * 10 }
            return if (m > 0) 9000 - abs(m) * 10 else -9000 + abs(m) * 10
        }
        return cp ?: 0
    }
}

object EvalMath {
    const val MATE_CP = 10_000
    const val MAX_CP_LOSS = 1_000

    fun whiteEvalFromEngine(scoreCp: Int?, mateIn: Int?, turn: Color): WhiteEval {
        if (mateIn != null) {
            if (mateIn == 0) {
                // Side to move is checkmated.
                val winner = turn.opposite()
                return WhiteEval(mate = 0, winner = winner)
            }
            val winner = if (mateIn > 0) turn else turn.opposite()
            val signed = if (winner == Color.WHITE) abs(mateIn) else -abs(mateIn)
            return WhiteEval(mate = signed, winner = winner)
        }
        val cp = scoreCp ?: 0
        return WhiteEval(cp = if (turn == Color.WHITE) cp else -cp)
    }

    fun evalToCp(eval: WhiteEval): Int {
        val mate = eval.mate
        if (mate != null) {
            if (eval.winner != null && eval.winner != Color.WHITE && eval.winner != Color.BLACK) return 0
            val distance = minOf(abs(mate), 100)
            val magnitude = MATE_CP - distance * 10
            val whiteWins = eval.winner?.let { it == Color.WHITE } ?: (mate > 0)
            return if (whiteWins) magnitude else -magnitude
        }
        return (eval.cp ?: 0).coerceIn(-MATE_CP + 1000, MATE_CP - 1000)
    }

    fun forColor(eval: WhiteEval, color: Color): WhiteEval {
        if (color == Color.WHITE) return eval
        return WhiteEval(
            cp = eval.cp?.let { -it },
            mate = eval.mate?.let { if (it == 0) 0 else -it },
            winner = eval.winner?.let { if (it == Color.WHITE) Color.BLACK else if (it == Color.BLACK) Color.WHITE else it }
        )
    }

    fun winProbabilityWhite(cpWhite: Int): Double {
        val cp = cpWhite.coerceIn(-MATE_CP, MATE_CP)
        return 50.0 + 50.0 * tanh(0.00184104 * cp)
    }

    fun winProbabilityDrop(cpBeforeMover: Int, cpAfterMover: Int): Double {
        val before = winProbabilityWhite(cpBeforeMover)
        val after = winProbabilityWhite(cpAfterMover)
        return (before - after).coerceAtLeast(0.0)
    }

    fun accuracyFromDrop(drop: Double): Double {
        val clamped = drop.coerceIn(0.0, 100.0)
        val value = 103.1668 * kotlin.math.exp(-0.04354 * clamped) - 3.1669
        return value.coerceIn(0.0, 100.0)
    }

    fun cpLoss(beforeMover: Int, afterMover: Int): Int =
        (beforeMover - afterMover).coerceIn(0, MAX_CP_LOSS)

    fun formatEval(eval: WhiteEval, withSign: Boolean = true): String {
        val mate = eval.mate
        if (mate != null) {
            if (mate == 0) return "#"
            val whiteWins = eval.winner?.let { it == Color.WHITE } ?: (mate > 0)
            val prefix = if (whiteWins) (if (withSign) "+" else "") else "-"
            return "$prefix" + "M${abs(mate)}"
        }
        val pawns = (eval.cp ?: 0) / 100.0
        if (abs(pawns) < 0.005) return "0.00"
        val formatted = String.format(java.util.Locale.US, "%.2f", abs(pawns))
        return if (pawns > 0) (if (withSign) "+" else "") + formatted else "-$formatted"
    }

    fun evalBarPercent(eval: WhiteEval): Float {
        val mate = eval.mate
        if (mate != null) {
            if (mate == 0) return if (eval.winner == Color.WHITE) 100f else 0f
            val whiteWins = eval.winner?.let { it == Color.WHITE } ?: (mate > 0)
            return if (whiteWins) 100f else 0f
        }
        return winProbabilityWhite(eval.cp ?: 0).toFloat().coerceIn(0f, 100f)
    }
}

/** Convert a UCI PV into SAN using a fresh position. Stops on the first invalid move. */
fun pvToSan(fen: String, pv: List<String>): List<String> {
    val pos = try { ChessPosition.fromFen(fen) } catch (_: Exception) { return emptyList() }
    val out = ArrayList<String>(pv.size)
    for (uci in pv) {
        val move = pos.applyUci(uci) ?: break
        // moveToSan must be computed before applying, so recompute via a copy below.
        // (The move is already applied; compute SAN from the pre-move position instead.)
        pos.undoMoveUnchecked()
        val san = pos.moveToSan(move)
        pos.applyUci(uci)
        out.add(san)
    }
    return out
}

fun EngineResult.toWhiteEval(fen: String): WhiteEval {
    val turn = try { ChessPosition.fromFen(fen).turn } catch (_: Exception) { Color.WHITE }
    return EvalMath.whiteEvalFromEngine(scoreCp, mateIn, turn)
}
