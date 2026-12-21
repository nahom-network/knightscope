package com.knightscope.mobile.data.remote

import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.PgnParser
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.chess.parsePgnDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

@Serializable
data class ChessComProfile(
    val username: String,
    val name: String? = null,
    val title: String? = null,
    val avatarUrl: String? = null,
    val countryCode: String? = null,
    val location: String? = null,
    val followers: Int? = null,
    val status: String? = null,
    val joined: Long? = null,
    val lastOnline: Long? = null,
    val profileUrl: String = "",
    val ratings: Map<String, Int> = emptyMap(),
    val ratingsBest: Map<String, Int> = emptyMap()
)

@Serializable
data class ChessComArchive(
    val year: Int,
    val month: Int,
    val url: String
) {
    val label: String
        get() {
            val names = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
            return "${names[(month - 1).coerceIn(0, 11)]} $year"
        }
}

@Serializable
data class ChessComGamesResult(
    val games: List<GameData>,
    val archive: ChessComArchive
)

class ChessComException(
    message: String,
    val statusCode: Int = 0,
    val kind: String = "error"
) : Exception(message)

/** Direct device-to-Chess.com public API client. No proxy or app server in between. */
class ChessComApi(
    private val baseUrl: String = "https://api.chess.com/pub",
    client: OkHttpClient? = null,
    private val json: Json = Json { ignoreUnknownKeys = true; isLenient = true }
) {
    private val http: OkHttpClient = client ?: OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    private fun encodeUsername(username: String): String =
        URLEncoder.encode(normalizeUsername(username), "UTF-8").replace("+", "%20")

    private suspend fun getText(path: String): String = withContext(Dispatchers.IO) {
        val request = Request.Builder()
            .url("${baseUrl.trimEnd('/')}$path")
            .header("Accept", "application/json")
            .header("User-Agent", "KnightScope-Android/1.0 (offline chess analysis app)")
            .get()
            .build()
        try {
            http.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    throw when (response.code) {
                        404 -> ChessComException("Chess.com player or resource not found.", 404, "not_found")
                        429 -> ChessComException("Chess.com is rate limiting requests. Please wait a moment and try again.", 429, "rate_limited")
                        in 500..599 -> ChessComException("Chess.com is having trouble right now (${response.code}). Your saved library still works offline.", response.code, "server")
                        else -> ChessComException("Chess.com request failed (${response.code}).", response.code, "http")
                    }
                }
                if (body.isBlank()) throw ChessComException("Chess.com returned an empty response.", response.code, "invalid_response")
                body
            }
        } catch (e: ChessComException) {
            throw e
        } catch (e: java.io.IOException) {
            throw ChessComException("Could not reach Chess.com. Check your connection — offline games and analysis still work.", 0, "network")
        }
    }

    suspend fun fetchPlayer(usernameRaw: String): ChessComProfile {
        val username = normalizeUsername(usernameRaw)
        validateUsername(username)?.let { throw ChessComException(it, 0, "invalid_username") }
        val encoded = encodeUsername(username)
        val profileDto = try {
            json.decodeFromString(ChessComPlayerDto.serializer(), getText("/player/$encoded"))
        } catch (e: ChessComException) {
            throw e
        } catch (_: Exception) {
            throw ChessComException("Chess.com returned an unreadable player profile.", 200, "invalid_response")
        }
        val statsDto: ChessComStatsDto? = try {
            json.decodeFromString(ChessComStatsDto.serializer(), getText("/player/$encoded/stats"))
        } catch (e: ChessComException) {
            if (e.kind == "network" || e.kind == "not_found") throw e
            null
        } catch (_: Exception) { null }
        val countryCode = extractCountryCode(profileDto.country)
        val ratings = LinkedHashMap<String, Int>()
        val best = LinkedHashMap<String, Int>()
        fun addRating(label: String, group: ChessComRatingGroup?) {
            group?.last?.rating?.let { ratings[label] = it }
            group?.best?.rating?.let { best[label] = it }
        }
        addRating("bullet", statsDto?.bullet)
        addRating("blitz", statsDto?.blitz)
        addRating("rapid", statsDto?.rapid)
        addRating("daily", statsDto?.daily)
        statsDto?.tactics?.let { tactics ->
            (tactics.rating ?: tactics.highest?.rating)?.let { ratings["tactics"] = it }
        }
        return ChessComProfile(
            username = profileDto.username ?: username,
            name = profileDto.name,
            title = profileDto.title,
            avatarUrl = profileDto.avatar,
            countryCode = countryCode,
            location = profileDto.location,
            followers = profileDto.followers,
            status = profileDto.status,
            joined = profileDto.joined?.let { it * 1000L },
            lastOnline = profileDto.last_online?.let { it * 1000L },
            profileUrl = profileDto.url ?: "https://www.chess.com/member/$username",
            ratings = ratings,
            ratingsBest = best
        )
    }

    suspend fun fetchArchives(usernameRaw: String): List<ChessComArchive> {
        val username = normalizeUsername(usernameRaw)
        validateUsername(username)?.let { throw ChessComException(it, 0, "invalid_username") }
        val dto = try {
            json.decodeFromString(ChessComArchivesDto.serializer(), getText("/player/${encodeUsername(username)}/games/archives"))
        } catch (e: ChessComException) {
            throw e
        } catch (_: Exception) {
            throw ChessComException("Chess.com returned unreadable archives.", 200, "invalid_response")
        }
        val result = ArrayList<ChessComArchive>()
        for (url in dto.archives) {
            val match = Regex("/(\\d{4})/(\\d{2})/?$").find(url) ?: continue
            val year = match.groupValues[1].toIntOrNull() ?: continue
            val month = match.groupValues[2].toIntOrNull() ?: continue
            if (month !in 1..12) continue
            result.add(ChessComArchive(year, month, url))
        }
        return result.sortedWith(compareByDescending<ChessComArchive> { it.year }.thenByDescending { it.month })
    }

    suspend fun fetchGames(usernameRaw: String, year: Int, month: Int): ChessComGamesResult {
        val username = normalizeUsername(usernameRaw)
        validateUsername(username)?.let { throw ChessComException(it, 0, "invalid_username") }
        require(month in 1..12) { "Month must be 1..12" }
        val monthStr = month.toString().padStart(2, '0')
        val dto = try {
            json.decodeFromString(ChessComGamesDto.serializer(), getText("/player/${encodeUsername(username)}/games/$year/$monthStr"))
        } catch (e: ChessComException) {
            throw e
        } catch (_: Exception) {
            throw ChessComException("Chess.com returned an unreadable game list.", 200, "invalid_response")
        }
        val archive = ChessComArchive(year, month, "${baseUrl.trimEnd('/')}/player/${encodeUsername(username)}/games/$year/$monthStr")
        val games = ArrayList<GameData>()
        for (raw in dto.games) {
            convertGame(raw, username)?.let { games.add(it) }
        }
        return ChessComGamesResult(games = games, archive = archive)
    }

    private fun convertGame(dto: ChessComGameDto, lookedUpUsername: String): GameData? {
        val pgn = dto.pgn ?: return null
        val parsed = try {
            PgnParser.parse(pgn, "chesscom").games.firstOrNull()
        } catch (_: Exception) { null } ?: return null
        val whiteName = dto.white?.username ?: parsed.white
        val blackName = dto.black?.username ?: parsed.black
        val whiteResult = dto.white?.result
        val blackResult = dto.black?.result
        val result = when {
            whiteResult == "win" -> "1-0"
            blackResult == "win" -> "0-1"
            !whiteResult.isNullOrBlank() && !blackResult.isNullOrBlank() -> "1/2-1/2"
            parsed.result != "*" -> parsed.result
            else -> "*"
        }
        val playerColor = when {
            whiteName.equals(lookedUpUsername, ignoreCase = true) -> "white"
            blackName.equals(lookedUpUsername, ignoreCase = true) -> "black"
            else -> ""
        }
        val timeClass = dto.time_class?.takeIf { it.isNotBlank() }
            ?: PgnParser.timeClassFromTimeControl(dto.time_control ?: parsed.timeControl)
        val playedAt = dto.end_time?.let { it * 1000L }?.takeIf { it > 0L } ?: parsed.playedAt
        val idBase = dto.uuid?.takeIf { it.isNotBlank() } ?: dto.url?.takeIf { it.isNotBlank() } ?: "${whiteName}_${blackName}_${dto.end_time}"
        val now = System.currentTimeMillis()
        val headers = parsed.headers.toMutableMap()
        dto.url?.let { headers["Link"] = it }
        headers["White"] = whiteName
        headers["Black"] = blackName
        headers["Result"] = result
        val ratingWhite = dto.white?.rating ?: parsed.whiteRating
        val ratingBlack = dto.black?.rating ?: parsed.blackRating
        ratingWhite?.let { headers["WhiteElo"] = it.toString() }
        ratingBlack?.let { headers["BlackElo"] = it.toString() }
        return parsed.copy(
            id = "chesscom-$idBase",
            source = "chesscom",
            headers = headers,
            white = whiteName,
            black = blackName,
            whiteRating = ratingWhite,
            blackRating = ratingBlack,
            result = result,
            timeClass = timeClass,
            timeControl = dto.time_control ?: parsed.timeControl,
            eco = parsed.eco.ifBlank { dto.eco ?: "" },
            opening = parsed.opening.ifBlank { dto.opening ?: "" },
            url = dto.url ?: "",
            playedAt = playedAt,
            createdAt = parsed.createdAt.takeIf { it > 0 } ?: now,
            updatedAt = now,
            playerColor = playerColor,
            sourceUsername = lookedUpUsername.lowercase(),
            event = parsed.event
        )
    }

    companion object {
        fun normalizeUsername(raw: String): String = raw.trim().removePrefix("@")

        fun validateUsername(raw: String): String? {
            val username = normalizeUsername(raw)
            if (username.isBlank()) return "Enter a Chess.com username."
            if (!Regex("^[A-Za-z0-9_-]{2,50}$").matches(username)) {
                return "Usernames use 2–50 letters, numbers, underscores or hyphens."
            }
            return null
        }

        private fun extractCountryCode(countryUrl: String?): String? {
            if (countryUrl.isNullOrBlank()) return null
            val code = countryUrl.trimEnd('/').substringAfterLast('/')
            if (code.length != 2) return null
            return code.uppercase()
        }
    }
}

@Serializable
private data class ChessComPlayerDto(
    val username: String? = null,
    @SerialName("player_id") val playerId: Long? = null,
    val title: String? = null,
    val name: String? = null,
    val avatar: String? = null,
    val country: String? = null,
    val location: String? = null,
    val followers: Int? = null,
    val status: String? = null,
    val joined: Long? = null,
    @SerialName("last_online") val last_online: Long? = null,
    val url: String? = null
)

@Serializable
private data class ChessComRatingDto(val rating: Int? = null)

@Serializable
private data class ChessComTacticsDto(
    val rating: Int? = null,
    val highest: ChessComRatingDto? = null,
    val lowest: ChessComRatingDto? = null
)

@Serializable
private data class ChessComRatingGroup(
    val last: ChessComRatingDto? = null,
    val best: ChessComRatingDto? = null
)

@Serializable
private data class ChessComStatsDto(
    @SerialName("chess_bullet") val chessBullet: ChessComRatingGroup? = null,
    @SerialName("chess_blitz") val chessBlitz: ChessComRatingGroup? = null,
    @SerialName("chess_rapid") val chessRapid: ChessComRatingGroup? = null,
    @SerialName("chess_daily") val chessDaily: ChessComRatingGroup? = null,
    val tactics: ChessComTacticsDto? = null
) {
    val bullet get() = chessBullet
    val blitz get() = chessBlitz
    val rapid get() = chessRapid
    val daily get() = chessDaily
}

@Serializable
private data class ChessComArchivesDto(val archives: List<String> = emptyList())

@Serializable
private data class ChessComGamesDto(val games: List<ChessComGameDto> = emptyList())

@Serializable
private data class ChessComGameSide(
    val username: String? = null,
    val rating: Int? = null,
    val result: String? = null
)

@Serializable
private data class ChessComGameDto(
    val url: String? = null,
    val pgn: String? = null,
    @SerialName("time_control") val time_control: String? = null,
    @SerialName("time_class") val time_class: String? = null,
    val rated: Boolean? = null,
    val rules: String? = null,
    @SerialName("end_time") val end_time: Long? = null,
    @SerialName("start_time") val start_time: Long? = null,
    val fen: String? = null,
    val eco: String? = null,
    val opening: String? = null,
    val uuid: String? = null,
    val white: ChessComGameSide? = null,
    val black: ChessComGameSide? = null
)
