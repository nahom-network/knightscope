package com.knightscope.mobile.chess

import kotlinx.serialization.Serializable
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

const val START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

@Serializable
data class MoveRecord(
    val ply: Int,
    val moveNumber: Int,
    val color: String,
    val uci: String,
    val san: String,
    val fenBefore: String,
    val fenAfter: String
) {
    val colorEnum: Color get() = if (color == "b") Color.BLACK else Color.WHITE
}

@Serializable
data class GameData(
    val id: String = "",
    val source: String = "pgn",
    val startFen: String = START_FEN,
    val moves: List<MoveRecord> = emptyList(),
    val headers: Map<String, String> = emptyMap(),
    val white: String = "",
    val black: String = "",
    val whiteRating: Int? = null,
    val blackRating: Int? = null,
    val result: String = "*",
    val timeClass: String = "",
    val timeControl: String = "",
    val eco: String = "",
    val opening: String = "",
    val url: String = "",
    val playedAt: Long = 0L,
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L,
    val playerColor: String = "", // "white" / "black" for Chess.com imports, else empty
    val sourceUsername: String = "",
    val event: String = ""
) {
    fun fens(): List<String> {
        val list = ArrayList<String>(moves.size + 1)
        list.add(startFen)
        for (m in moves) list.add(m.fenAfter)
        return list
    }

    fun positionAt(ply: Int): ChessPosition {
        val fen = when {
            ply <= 0 -> startFen
            ply >= moves.size -> moves.last().fenAfter
            else -> moves[ply - 1].fenAfter
        }
        return ChessPosition.fromFen(fen)
    }

    val finalFen: String get() = moves.lastOrNull()?.fenAfter ?: startFen
    val sanMoves: List<String> get() = moves.map { it.san }
    val uciMoves: List<String> get() = moves.map { it.uci }
    val lastPly: Int get() = moves.size

    val playerSide: Color? get() = when (playerColor) {
        "white" -> Color.WHITE
        "black" -> Color.BLACK
        else -> null
    }

    fun playerSummary(): String = when {
        white.isBlank() && black.isBlank() -> "Position"
        else -> listOf(white.ifBlank { "White" }, black.ifBlank { "Black" }).joinToString(" vs ")
    }

    fun resultText(): String = when (result) {
        "1-0", "0-1", "1/2-1/2" -> result
        else -> if (moves.isEmpty()) "*" else try { positionAt(moves.size).resultText() } catch (_: Exception) { "*" }
    }

    fun outcomeForColor(color: Color): String {
        val r = resultText()
        return when {
            r == "1-0" -> if (color == Color.WHITE) "win" else "loss"
            r == "0-1" -> if (color == Color.BLACK) "win" else "loss"
            r == "1/2-1/2" -> "draw"
            else -> "unknown"
        }
    }

    fun displayDate(): String {
        val millis = playedAt
        if (millis <= 0L) return ""
        return SimpleDateFormat("MMM d, yyyy", Locale.US).format(Date(millis))
    }

    fun toPgn(): String {
        val tagOrder = listOf("Event", "Site", "Date", "Round", "White", "Black", "Result")
        val tagValues = LinkedHashMap<String, String>()
        tagValues["Event"] = headers["Event"] ?: event.ifBlank { "KnightScope Game" }
        tagValues["Site"] = headers["Site"] ?: if (url.isNotBlank()) url else "KnightScope Mobile"
        tagValues["Date"] = headers["Date"] ?: formatPgnDate(playedAt)
        tagValues["Round"] = headers["Round"] ?: "-"
        tagValues["White"] = headers["White"] ?: white.ifBlank { "White" }
        tagValues["Black"] = headers["Black"] ?: black.ifBlank { "Black" }
        tagValues["Result"] = headers["Result"] ?: resultText()
        for (key in listOf("ECO", "Opening", "TimeControl", "Termination", "UTCDate", "UTCTime", "WhiteElo", "BlackElo", "Link")) {
            val v = headers[key] ?: when (key) {
                "ECO" -> eco.takeIf { it.isNotBlank() }
                "Opening" -> opening.takeIf { it.isNotBlank() }
                "TimeControl" -> timeControl.takeIf { it.isNotBlank() }
                "Link" -> url.takeIf { it.isNotBlank() }
                else -> null
            }
            if (!v.isNullOrBlank()) tagValues[key] = v
        }
        if (startFen != START_FEN) {
            tagValues["SetUp"] = "1"
            tagValues["FEN"] = startFen
        }
        for ((k, v) in headers) {
            if (k !in tagValues && k !in listOf("SetUp", "FEN") && v.isNotBlank()) tagValues[k] = v
        }
        val sb = StringBuilder()
        for (key in tagOrder) {
            sb.append('[').append(key).append(" \"").append(escapeHeader(tagValues[key] ?: "")).append("\"]\n")
        }
        for ((k, v) in tagValues) {
            if (k !in tagOrder) sb.append('[').append(k).append(" \"").append(escapeHeader(v)).append("\"]\n")
        }
        sb.append('\n')
        if (moves.isNotEmpty()) {
            val tokens = ArrayList<String>()
            var expectWhite = true
            for (m in moves) {
                if (m.color == "w") {
                    tokens.add("${m.moveNumber}.")
                    tokens.add(m.san)
                    expectWhite = false
                } else {
                    if (expectWhite) tokens.add("${m.moveNumber}...")
                    tokens.add(m.san)
                    expectWhite = true
                }
            }
            tokens.add(resultText())
            var lineLen = 0
            for (token in tokens) {
                if (lineLen > 0 && lineLen + token.length + 1 > 80) {
                    sb.append('\n')
                    lineLen = 0
                }
                if (lineLen > 0) {
                    sb.append(' ')
                    lineLen++
                }
                sb.append(token)
                lineLen += token.length
            }
            sb.append('\n')
        } else {
            sb.append(resultText()).append('\n')
        }
        return sb.toString()
    }

    private fun startPositionFullmove(): Int = startFen.split(Regex("\\s+")).getOrNull(5)?.toIntOrNull() ?: 1

    companion object {
        fun escapeHeader(value: String): String = value.replace("\\", "\\\\").replace("\"", "\\\"")

        fun formatPgnDate(millis: Long): String {
            if (millis <= 0L) return "????.??.??"
            val fmt = SimpleDateFormat("yyyy.MM.dd", Locale.US)
            return fmt.format(Date(millis))
        }

        fun newId(prefix: String): String = "$prefix-${UUID.randomUUID()}"
    }
}

/** Builds a standard game from a FEN and a list of UCI moves (used by coach/import tests). */
fun buildGameFromMoves(startFen: String = START_FEN, uciMoves: List<String>, id: String = GameData.newId("game")): GameData {
    val pos = ChessPosition.fromFen(startFen)
    val moves = ArrayList<MoveRecord>()
    var ply = 0
    for (uci in uciMoves) {
        val before = pos.fen()
        val turn = pos.turn
        val moveNo = pos.fullmoveNumber
        val move = pos.moveFromUci(uci) ?: error("Illegal UCI move $uci in ${pos.fen()}")
        val san = pos.moveToSan(move)
        pos.makeMoveUnchecked(move)
        moves.add(MoveRecord(ply, moveNo, if (turn == Color.WHITE) "w" else "b", move.uci(), san, before, pos.fen()))
        ply++
    }
    return GameData(
        id = id,
        startFen = startFen,
        moves = moves,
        white = "White",
        black = "Black",
        result = pos.resultText(),
        createdAt = System.currentTimeMillis(),
        updatedAt = System.currentTimeMillis()
    )
}

fun parsePgnDate(date: String?, time: String?): Long {
    if (date.isNullOrBlank() || !date.matches(Regex("\\d{4}\\.\\d{2}\\.\\d{2}"))) return 0L
    val t = if (!time.isNullOrBlank() && time.matches(Regex("\\d{2}:\\d{2}:\\d{2}"))) time else "12:00:00"
    return try {
        val fmt = SimpleDateFormat("yyyy.MM.dd HH:mm:ss", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        fmt.parse("$date $t")?.time ?: 0L
    } catch (_: Exception) { 0L }
}
