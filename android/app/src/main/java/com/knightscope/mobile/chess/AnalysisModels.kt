package com.knightscope.mobile.chess

import kotlinx.serialization.Serializable

enum class AnalysisPreset(val key: String, val label: String, val tagline: String, val depth: Int, val movetimeMs: Long, val multiPv: Int) {
    QUICK("quick", "Quick", "Fast scan for every game", 3, 180, 2),
    NORMAL("normal", "Normal", "Balanced review", 4, 350, 2),
    DEEP("deep", "Deep", "Maximum local insight", 5, 650, 3);

    companion object {
        fun fromKey(key: String?): AnalysisPreset = entries.firstOrNull { it.key == key } ?: NORMAL
    }
}

object MoveClass {
    const val BRILLIANT = "brilliant"
    const val GREAT = "great"
    const val BEST = "best"
    const val EXCELLENT = "excellent"
    const val GOOD = "good"
    const val INACCURACY = "inaccuracy"
    const val MISTAKE = "mistake"
    const val BLUNDER = "blunder"
    const val MISSED_WIN = "missed_win"
    const val MISSED_OPPORTUNITY = "missed_opportunity"
    const val FORCED = "forced"

    val order = listOf(BRILLIANT, GREAT, BEST, EXCELLENT, GOOD, INACCURACY, MISTAKE, BLUNDER, MISSED_WIN, MISSED_OPPORTUNITY, FORCED)

    data class Meta(val label: String, val short: String, val description: String, val colorHex: Long)

    fun meta(id: String): Meta = when (id) {
        BRILLIANT -> Meta("Brilliant", "!!", "A sound, exceptional sacrifice that matches the engine's top choice.", 0xFF1B9A8A)
        GREAT -> Meta("Great", "!", "The engine's top move and clearly ahead of every alternative.", 0xFF3978C9)
        BEST -> Meta("Best", "★", "Matches the engine's preferred move.", 0xFF23845C)
        EXCELLENT -> Meta("Excellent", "✓", "A very strong move that keeps almost all of the position's value.", 0xFF3F9278)
        GOOD -> Meta("Good", "·", "A reasonable move with no meaningful change in the evaluation.", 0xFF7D9085)
        INACCURACY -> Meta("Inaccuracy", "?!", "A small but meaningful concession.", 0xFFC9962E)
        MISTAKE -> Meta("Mistake", "?", "A significant evaluation loss that changes the character of the game.", 0xFFD5762E)
        BLUNDER -> Meta("Blunder", "??", "A major evaluation loss, often turning a win or draw into a loss.", 0xFFBF4338)
        MISSED_WIN -> Meta("Missed win", "±", "A winning position was not maintained.", 0xFFAD3F6C)
        MISSED_OPPORTUNITY -> Meta("Missed opportunity", "△", "A promising position was not converted into a clear advantage.", 0xFF8557B5)
        FORCED -> Meta("Forced", "□", "There was only one legal move.", 0xFF78867F)
        else -> Meta("Move", "·", "", 0xFF7D9085)
    }

    fun isNegative(id: String): Boolean = id in setOf(INACCURACY, MISTAKE, BLUNDER, MISSED_WIN, MISSED_OPPORTUNITY)
    fun isPositive(id: String): Boolean = id in setOf(BRILLIANT, GREAT, BEST, EXCELLENT)
    fun isMistakeForPractice(id: String): Boolean = id in setOf(INACCURACY, MISTAKE, BLUNDER, MISSED_WIN, MISSED_OPPORTUNITY)
}

@Serializable
data class PositionAnalysis(
    val ply: Int,
    val fen: String,
    val turn: String,
    val depth: Int = 0,
    val bestMoveUci: String? = null,
    val bestMoveSan: String? = null,
    val evalWhite: WhiteEval = WhiteEval(cp = 0),
    val lines: List<EngineLine> = emptyList(),
    val nodes: Long = 0,
    val timeMs: Long = 0,
    val terminal: String? = null
)

@Serializable
data class MoveAnalysis(
    val ply: Int,
    val moveNumber: Int,
    val color: String,
    val san: String,
    val uci: String,
    val fenBefore: String,
    val fenAfter: String,
    val evalBefore: WhiteEval,
    val evalAfter: WhiteEval,
    val classification: String,
    val tags: List<String> = emptyList(),
    val cpLoss: Int = 0,
    val winProbDrop: Double = 0.0,
    val accuracy: Double = 100.0,
    val explanation: String = "",
    val isCritical: Boolean = false,
    val bestMoveSan: String? = null,
    val bestMoveUci: String? = null,
    val bestLineSan: List<String> = emptyList()
) {
    val classMeta: MoveClass.Meta get() = MoveClass.meta(classification)
    val colorEnum: Color get() = if (color == "b") Color.BLACK else Color.WHITE
}

@Serializable
data class PlayerStats(
    val moveCount: Int = 0,
    val accuracy: Double = 0.0,
    val averageCpLoss: Double = 0.0,
    val counts: Map<String, Int> = emptyMap()
)

@Serializable
data class OpeningInfo(
    val eco: String = "",
    val name: String = "",
    val variation: String? = null,
    val moves: List<String> = emptyList()
)

object AnalysisNotes {
    const val ACCURACY = "KnightScope Accuracy is a win-probability estimate adapted from the open-source Lichess accuracy formula: expected score = 50 + 50·tanh(0.00184104·cp); each move is scored as 103.1668·e^(−0.04354·win-probability drop) − 3.1669, clamped to 0–100. It is not Chess.com's proprietary accuracy metric."
    const val CLASSIFICATION = "Moves are classified with the built-in KnightScope engine using evaluation loss, win-probability swing, legal-move availability, candidate spacing, sacrifice checks and game-state swings."
    const val ENGINE = "KnightScope Kotlin Engine — an on-device alpha-beta engine. Nothing leaves your phone."
}

@Serializable
data class AnalysisRecord(
    val gameId: String,
    val status: String = "running", // running, complete, cancelled, error
    val progress: Double = 0.0,
    val stage: String = "",
    val preset: String = AnalysisPreset.NORMAL.key,
    val positions: List<PositionAnalysis> = emptyList(),
    val moves: List<MoveAnalysis> = emptyList(),
    val white: PlayerStats = PlayerStats(),
    val black: PlayerStats = PlayerStats(),
    val opening: OpeningInfo? = null,
    val criticalMoments: List<Int> = emptyList(),
    val engineName: String = "KnightScope Kotlin Engine",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val durationMs: Long = 0L,
    val error: String? = null,
    val accuracyNote: String = AnalysisNotes.ACCURACY,
    val classificationNote: String = AnalysisNotes.CLASSIFICATION
) {
    val isComplete: Boolean get() = status == "complete"
    fun moveAtPly(ply: Int): MoveAnalysis? = moves.firstOrNull { it.ply == ply }
    fun positionAtPly(ply: Int): PositionAnalysis? = positions.firstOrNull { it.ply == ply }
    fun mistakesFor(color: Color?): List<MoveAnalysis> =
        moves.filter { MoveClass.isMistakeForPractice(it.classification) && (color == null || it.colorEnum == color) }
}
