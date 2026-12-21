package com.knightscope.mobile.chess

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

data class OpeningEntry(
    val eco: String,
    val name: String,
    val uciMoves: List<String>,
    val sanMoves: List<String>,
    val uciKey: String
) {
    val baseName: String get() = name.substringBefore(':').trim()
    val variation: String? get() = if (name.contains(':')) name.substringAfter(':').trim() else null
}

data class OpeningMatchInfo(
    val eco: String,
    val name: String,
    val variation: String?,
    val moves: List<String>
)

/** Local ECO opening book loaded from the bundled openings.json asset. */
class OpeningBook private constructor(private val map: Map<String, OpeningEntry>) {

    fun match(uciMoves: List<String>): OpeningEntry? {
        if (uciMoves.isEmpty()) return null
        val maxDepth = minOf(32, uciMoves.size)
        for (depth in maxDepth downTo 1) {
            val key = uciMoves.subList(0, depth).joinToString(" ")
            map[key]?.let { return it }
        }
        return null
    }

    fun detect(uciMoves: List<String>, sanMoves: List<String>? = null, headerEco: String? = null, headerOpening: String? = null): OpeningMatchInfo? {
        val match = match(uciMoves)
        if (match != null) {
            return OpeningMatchInfo(match.eco, match.name, match.variation, sanMoves?.take(match.sanMoves.size) ?: match.sanMoves)
        }
        if (!headerEco.isNullOrBlank() || !headerOpening.isNullOrBlank()) {
            return OpeningMatchInfo(headerEco ?: "", headerOpening ?: "Unknown opening", null, sanMoves?.take(8) ?: emptyList())
        }
        return null
    }

    val size: Int get() = map.size

    companion object {
        fun fromJson(json: String): OpeningBook {
            val array = Json.parseToJsonElement(json).jsonArray
            val map = HashMap<String, OpeningEntry>(array.size)
            for (el in array) {
                val arr = el as? JsonArray ?: continue
                if (arr.size < 4) continue
                val eco = arr[0].jsonPrimitive.content
                val name = arr[1].jsonPrimitive.content
                val uciJoined = arr[2].jsonPrimitive.content
                val sanJoined = arr[3].jsonPrimitive.content
                val uci = if (uciJoined.isBlank()) emptyList() else uciJoined.split(' ')
                val san = if (sanJoined.isBlank()) emptyList() else sanJoined.split(' ')
                map[uciJoined] = OpeningEntry(eco, name, uci, san, uciJoined)
            }
            return OpeningBook(map)
        }

        val EMPTY = OpeningBook(emptyMap())
    }
}
