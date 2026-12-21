package com.knightscope.mobile.chess

data class ParsedPgn(
    val games: List<GameData>,
    val errors: List<String>
)

object PgnParser {

    private val headerRegex = Regex("^\\[([A-Za-z0-9_]+)\\s+\"((?:[^\"\\\\]|\\\\.)*)\"\\]\\s*$")
    private val resultTokens = setOf("1-0", "0-1", "1/2-1/2", "*")

    fun parse(text: String, source: String = "pgn"): ParsedPgn {
        val chunks = splitGames(text)
        val games = ArrayList<GameData>()
        val errors = ArrayList<String>()
        if (chunks.isEmpty()) {
            return ParsedPgn(emptyList(), listOf("No PGN content found."))
        }
        chunks.forEachIndexed { index, chunk ->
            try {
                val game = parseGame(chunk, source)
                if (game.moves.isEmpty() && game.result == "*" && game.startFen == START_FEN) {
                    errors.add("Game ${index + 1}: no moves found.")
                } else {
                    games.add(game)
                }
            } catch (e: Exception) {
                errors.add("Game ${index + 1}: ${e.message ?: "Invalid PGN"}")
            }
        }
        return ParsedPgn(games, errors)
    }

    fun parseSingle(text: String, source: String = "pgn"): GameData {
        val parsed = parse(text, source)
        return parsed.games.firstOrNull() ?: throw IllegalArgumentException(parsed.errors.firstOrNull() ?: "Invalid PGN")
    }

    private fun splitGames(text: String): List<String> {
        val normalized = text.replace("\r\n", "\n").replace('\r', '\n')
        val lines = normalized.split('\n')
        val chunks = ArrayList<String>()
        val current = StringBuilder()
        var seenMovetext = false
        var seenHeader = false

        fun flush() {
            if (current.isNotBlank()) chunks.add(current.toString())
            current.setLength(0)
            seenMovetext = false
            seenHeader = false
        }

        for (line in lines) {
            val trimmed = line.trim()
            val isHeader = headerRegex.matches(trimmed)
            if (isHeader && seenMovetext) {
                flush()
            }
            if (trimmed.isNotEmpty()) {
                if (isHeader) seenHeader = true
                else if (!trimmed.startsWith(";")) seenMovetext = true
            }
            current.append(line).append('\n')
        }
        flush()
        return chunks
    }

    private fun parseGame(chunk: String, source: String): GameData {
        val headers = LinkedHashMap<String, String>()
        val movetextLines = ArrayList<String>()
        for (line in chunk.split('\n')) {
            val trimmed = line.trim()
            val match = headerRegex.matchEntire(trimmed)
            if (match != null) {
                val key = match.groupValues[1]
                val value = unescape(match.groupValues[2])
                headers[key] = value
            } else if (trimmed.isNotEmpty()) {
                movetextLines.add(trimmed)
            }
        }
        val movetext = stripCommentsAndVariations(movetextLines.joinToString(" "))
        val tokens = tokenizeMovetext(movetext)
        if (tokens.isEmpty() && headers.isEmpty()) throw IllegalArgumentException("Not a PGN game")

        val startFen = headers["FEN"]?.takeIf { it.isNotBlank() } ?: START_FEN
        val pos = ChessPosition.fromFen(startFen)
        val moves = ArrayList<MoveRecord>()
        var ply = 0
        var result = "*"
        var detectedResult: String? = null
        var tokenError: String? = null

        for (raw in tokens) {
            if (raw in resultTokens) {
                detectedResult = raw
                break
            }
            if (raw.startsWith("$")) continue
            var token = raw.trim()
            // Remove leading move numbers such as "1." or "12..."
            token = token.replace(Regex("^\\d+\\.+"), "")
            if (token.isEmpty() || token.matches(Regex("^\\d+\\.+$"))) continue
            // Some PGNs attach move numbers to SAN tokens: "1.e4" was handled above.
            token = token.replace(Regex("[!?]+$"), "")
            if (token.isEmpty() || token in resultTokens) continue
            if (token.equals("e.p.", true) || token.equals("ep", true)) continue
            val before = pos.fen()
            val turn = pos.turn
            val moveNo = pos.fullmoveNumber
            val move = pos.moveFromSan(token)
            if (move == null) {
                tokenError = "Illegal move \"$raw\" after ${moves.size} moves."
                break
            }
            val san = pos.moveToSan(move)
            pos.makeMoveUnchecked(move)
            moves.add(MoveRecord(ply, moveNo, if (turn == Color.WHITE) "w" else "b", move.uci(), san, before, pos.fen()))
            ply++
        }
        if (tokenError != null) throw IllegalArgumentException(tokenError)

        result = headers["Result"]?.takeIf { it in resultTokens } ?: detectedResult ?: pos.resultText()
        if (result == "*" && moves.isNotEmpty()) result = pos.resultText()
        val white = headers["White"] ?: ""
        val black = headers["Black"] ?: ""
        val event = headers["Event"] ?: ""
        val now = System.currentTimeMillis()
        return GameData(
            id = GameData.newId(source),
            source = source,
            startFen = startFen,
            moves = moves,
            headers = headers,
            white = white,
            black = black,
            whiteRating = headers["WhiteElo"]?.toIntOrNull(),
            blackRating = headers["BlackElo"]?.toIntOrNull(),
            result = result,
            timeClass = timeClassFromHeaders(headers),
            timeControl = headers["TimeControl"] ?: "",
            eco = headers["ECO"] ?: "",
            opening = headers["Opening"] ?: "",
            url = headers["Link"] ?: "",
            playedAt = parsePgnDate(headers["UTCDate"] ?: headers["Date"], headers["UTCTime"]),
            createdAt = now,
            updatedAt = now,
            event = event
        )
    }

    private fun unescape(value: String): String =
        value.replace("\\\"", "\"").replace("\\\\", "\\")

    /** Removes {comments}, ; comments and (nested variations) from movetext. */
    fun stripCommentsAndVariations(movetext: String): String {
        val out = StringBuilder(movetext.length)
        var braceDepth = 0
        var parenDepth = 0
        var i = 0
        var lineComment = false
        while (i < movetext.length) {
            val c = movetext[i]
            if (lineComment) {
                if (c == '\n') lineComment = false
                i++
                continue
            }
            if (braceDepth > 0) {
                if (c == '}') braceDepth--
                i++
                continue
            }
            if (c == '{') { braceDepth++; i++; continue }
            if (c == ';' && parenDepth == 0) { lineComment = true; i++; continue }
            if (c == '(') { parenDepth++; i++; continue }
            if (c == ')') { if (parenDepth > 0) parenDepth--; i++; continue }
            if (parenDepth == 0) out.append(c)
            i++
        }
        return out.toString()
    }

    private fun tokenizeMovetext(movetext: String): List<String> =
        movetext.split(Regex("\\s+")).map { it.trim() }.filter { it.isNotEmpty() }

    private fun timeClassFromHeaders(headers: Map<String, String>): String {
        val tc = headers["TimeControl"] ?: return ""
        if (tc == "-") return "correspondence"
        return timeClassFromTimeControl(tc)
    }

    fun timeClassFromTimeControl(tc: String): String {
        val first = tc.substringBefore('/').substringBefore('+').toIntOrNull() ?: return ""
        return when {
            first in 1..179 -> "bullet"
            first in 180..599 -> "blitz"
            first in 600..3599 -> "rapid"
            first >= 3600 -> "daily"
            else -> ""
        }
    }
}
