package com.knightscope.mobile.data.repo

import android.content.Context
import com.knightscope.mobile.chess.AnalysisRecord
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.data.local.AnalysisDao
import com.knightscope.mobile.data.local.AnalysisEntity
import com.knightscope.mobile.data.local.ChessComCacheDao
import com.knightscope.mobile.data.local.ChessComCacheEntity
import com.knightscope.mobile.data.local.GameDao
import com.knightscope.mobile.data.local.GameEntity
import com.knightscope.mobile.data.local.KnightScopeDatabase
import com.knightscope.mobile.data.local.PracticeDao
import com.knightscope.mobile.data.local.PracticeEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

@Serializable
data class PracticeProgress(
    val solvedPlies: List<Int> = emptyList(),
    val firstTryPlies: List<Int> = emptyList(),
    val attempts: Int = 0
)

class GameRepository(
    private val gameDao: GameDao,
    private val analysisDao: AnalysisDao,
    private val practiceDao: PracticeDao,
    private val json: Json
) {
    fun observeGames(): Flow<List<GameData>> = gameDao.observeAll().map { list -> list.mapNotNull { decodeGame(it.payload) } }
    fun observeReviewedIds(): Flow<Set<String>> = gameDao.observeAll().map { list -> list.filter { it.reviewed }.map { it.id }.toSet() }
    fun observeAnalysis(gameId: String): Flow<AnalysisRecord?> = analysisDao.observe(gameId).map { it?.let { e -> decodeAnalysis(e.payload) } }
    fun observePractice(gameId: String): Flow<PracticeProgress?> = practiceDao.observe(gameId).map { it?.let { e -> decodePractice(e.payload) } }

    suspend fun getGame(id: String): GameData? = withContext(Dispatchers.IO) {
        gameDao.getById(id)?.let { decodeGame(it.payload) }
    }

    suspend fun getAnalysis(gameId: String): AnalysisRecord? = withContext(Dispatchers.IO) {
        analysisDao.get(gameId)?.let { decodeAnalysis(it.payload) }
    }

    suspend fun getPractice(gameId: String): PracticeProgress = withContext(Dispatchers.IO) {
        practiceDao.get(gameId)?.let { decodePractice(it.payload) } ?: PracticeProgress()
    }

    suspend fun saveGame(game: GameData): GameData = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val id = game.id.ifBlank { GameData.newId(game.source.ifBlank { "game" }) }
        val existing = gameDao.getById(id)
        val saved = game.copy(
            id = id,
            createdAt = if (game.createdAt > 0) game.createdAt else now,
            updatedAt = now
        )
        val reviewed = existing?.reviewed ?: false
        gameDao.upsert(
            GameEntity(
                id = saved.id,
                source = saved.source,
                white = saved.white,
                black = saved.black,
                result = saved.result,
                playedAt = saved.playedAt,
                createdAt = saved.createdAt,
                updatedAt = saved.updatedAt,
                playerColor = saved.playerColor,
                timeClass = saved.timeClass,
                opening = saved.opening,
                eco = saved.eco,
                sourceUsername = saved.sourceUsername,
                reviewed = reviewed,
                payload = json.encodeToString(saved)
            )
        )
        saved
    }

    suspend fun saveGames(games: List<GameData>): List<GameData> = games.map { saveGame(it) }

    suspend fun deleteGame(id: String) = withContext(Dispatchers.IO) {
        gameDao.delete(id)
        analysisDao.delete(id)
        practiceDao.delete(id)
    }

    suspend fun removeAnalysis(gameId: String) = withContext(Dispatchers.IO) {
        analysisDao.delete(gameId)
        practiceDao.delete(gameId)
        gameDao.setReviewed(gameId, false)
    }

    suspend fun setReviewed(gameId: String, reviewed: Boolean) = withContext(Dispatchers.IO) {
        gameDao.setReviewed(gameId, reviewed)
    }

    suspend fun saveAnalysis(record: AnalysisRecord) = withContext(Dispatchers.IO) {
        val encoded = json.encodeToString(record)
        analysisDao.upsert(
            AnalysisEntity(
                gameId = record.gameId,
                status = record.status,
                progress = record.progress,
                preset = record.preset,
                updatedAt = System.currentTimeMillis(),
                payload = encoded
            )
        )
        if (record.status == "complete") {
            gameDao.setReviewed(record.gameId, true)
        }
    }

    suspend fun savePractice(gameId: String, progress: PracticeProgress) = withContext(Dispatchers.IO) {
        practiceDao.upsert(
            PracticeEntity(
                gameId = gameId,
                attempts = progress.attempts,
                updatedAt = System.currentTimeMillis(),
                payload = json.encodeToString(progress)
            )
        )
    }

    suspend fun isReviewed(gameId: String): Boolean = withContext(Dispatchers.IO) {
        gameDao.getById(gameId)?.reviewed ?: false
    }

    suspend fun reviewedIds(): Set<String> = withContext(Dispatchers.IO) {
        gameDao.getAll().filter { it.reviewed }.map { it.id }.toSet()
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        gameDao.clear()
        analysisDao.clear()
        practiceDao.clear()
        chessComCacheClear?.invoke()
    }

    var chessComCacheClear: (suspend () -> Unit)? = null

    private fun decodeGame(payload: String): GameData? = try { json.decodeFromString<GameData>(payload) } catch (_: Exception) { null }
    private fun decodeAnalysis(payload: String): AnalysisRecord? = try { json.decodeFromString<AnalysisRecord>(payload) } catch (_: Exception) { null }
    private fun decodePractice(payload: String): PracticeProgress? = try { json.decodeFromString<PracticeProgress>(payload) } catch (_: Exception) { null }
}

sealed interface LoadOutcome<out T> {
    data class Fresh<T>(val data: T) : LoadOutcome<T>
    data class Cached<T>(val data: T, val warning: String) : LoadOutcome<T>
    data class Failure(val message: String, val kind: String = "error") : LoadOutcome<Nothing>
}

class ChessComRepository(
    private val api: com.knightscope.mobile.data.remote.ChessComApi,
    private val cacheDao: ChessComCacheDao,
    private val json: Json,
    private val clock: () -> Long = { System.currentTimeMillis() }
) {
    private fun key(prefix: String, username: String, suffix: String = ""): String =
        "$prefix:${username.trim().removePrefix("@").lowercase()}$suffix"

    private suspend fun <T> readCache(key: String, serializer: kotlinx.serialization.KSerializer<T>): T? =
        withContext(Dispatchers.IO) {
            cacheDao.get(key)?.let { entity ->
                try { json.decodeFromString(serializer, entity.payload) } catch (_: Exception) { null }
            }
        }

    private suspend fun writeCache(key: String, payload: String) = withContext(Dispatchers.IO) {
        cacheDao.upsert(ChessComCacheEntity(key, payload, clock()))
    }

    suspend fun loadProfile(username: String): LoadOutcome<com.knightscope.mobile.data.remote.ChessComProfile> {
        val k = key("profile", username)
        return try {
            val profile = api.fetchPlayer(username)
            writeCache(k, json.encodeToString(com.knightscope.mobile.data.remote.ChessComProfile.serializer(), profile))
            LoadOutcome.Fresh(profile)
        } catch (e: com.knightscope.mobile.data.remote.ChessComException) {
            val cached = readCache(k, com.knightscope.mobile.data.remote.ChessComProfile.serializer())
            if (cached != null) LoadOutcome.Cached(cached, e.message ?: "Showing saved profile") else LoadOutcome.Failure(e.message ?: "Request failed", e.kind)
        }
    }

    suspend fun loadArchives(username: String): LoadOutcome<List<com.knightscope.mobile.data.remote.ChessComArchive>> {
        val k = key("archives", username)
        return try {
            val archives = api.fetchArchives(username)
            writeCache(k, json.encodeToString(kotlinx.serialization.builtins.ListSerializer(com.knightscope.mobile.data.remote.ChessComArchive.serializer()), archives))
            LoadOutcome.Fresh(archives)
        } catch (e: com.knightscope.mobile.data.remote.ChessComException) {
            val cached = readCache(k, kotlinx.serialization.builtins.ListSerializer(com.knightscope.mobile.data.remote.ChessComArchive.serializer()))
            if (cached != null) LoadOutcome.Cached(cached, e.message ?: "Showing saved archives") else LoadOutcome.Failure(e.message ?: "Request failed", e.kind)
        }
    }

    suspend fun loadGames(username: String, year: Int, month: Int): LoadOutcome<List<GameData>> {
        val k = key("games", username, ":$year-${month.toString().padStart(2, '0')}")
        return try {
            val result = api.fetchGames(username, year, month)
            writeCache(k, json.encodeToString(kotlinx.serialization.builtins.ListSerializer(GameData.serializer()), result.games))
            LoadOutcome.Fresh(result.games)
        } catch (e: com.knightscope.mobile.data.remote.ChessComException) {
            val cached = readCache(k, kotlinx.serialization.builtins.ListSerializer(GameData.serializer()))
            if (cached != null) LoadOutcome.Cached(cached, e.message ?: "Showing saved games") else LoadOutcome.Failure(e.message ?: "Request failed", e.kind)
        }
    }

    suspend fun cachedProfile(username: String): com.knightscope.mobile.data.remote.ChessComProfile? =
        readCache(key("profile", username), com.knightscope.mobile.data.remote.ChessComProfile.serializer())

    suspend fun clearCache() = withContext(Dispatchers.IO) { cacheDao.clear() }
}

class AppContainer(context: Context) {
    val json: Json = Json { ignoreUnknownKeys = true; encodeDefaults = true; isLenient = true }
    val database: KnightScopeDatabase = KnightScopeDatabase.get(context)
    val repository = GameRepository(database.gameDao(), database.analysisDao(), database.practiceDao(), json).also {
        it.chessComCacheClear = { database.chessComCacheDao().clear() }
    }
    val chessComApi = com.knightscope.mobile.data.remote.ChessComApi(json = json)
    val chessComRepository = ChessComRepository(chessComApi, database.chessComCacheDao(), json)
    val openingBook: com.knightscope.mobile.chess.OpeningBook = try {
        context.assets.open("openings.json").bufferedReader().use { com.knightscope.mobile.chess.OpeningBook.fromJson(it.readText()) }
    } catch (_: Exception) {
        com.knightscope.mobile.chess.OpeningBook.EMPTY
    }
    val engine = com.knightscope.mobile.chess.ChessEngine()
    val analyzer = com.knightscope.mobile.chess.GameAnalyzer(engine, openingBook)
    val settings = SettingsStore(context)
}
