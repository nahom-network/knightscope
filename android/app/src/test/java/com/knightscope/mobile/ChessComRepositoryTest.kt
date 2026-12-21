package com.knightscope.mobile

import com.knightscope.mobile.data.local.ChessComCacheDao
import com.knightscope.mobile.data.local.ChessComCacheEntity
import com.knightscope.mobile.data.remote.ChessComApi
import com.knightscope.mobile.data.repo.ChessComRepository
import com.knightscope.mobile.data.repo.LoadOutcome
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeCacheDao : ChessComCacheDao {
    val entries = LinkedHashMap<String, ChessComCacheEntity>()
    override suspend fun get(key: String): ChessComCacheEntity? = entries[key]
    override suspend fun upsert(entity: ChessComCacheEntity) { entries[entity.key] = entity }
    override suspend fun clear() { entries.clear() }
}

class ChessComRepositoryTest {
    private val server = MockWebServer().apply { start() }
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; isLenient = true }
    private val dao = FakeCacheDao()
    private val repo = ChessComRepository(ChessComApi(baseUrl = server.url("/pub").toString(), json = json), dao, json)

    @After
    fun tearDown() {
        runCatching { server.shutdown() }
    }

    @Test
    fun fallsBackToLocalCacheWhenChessComIsUnreachable() = runBlocking {
        server.enqueue(MockResponse().setBody("""{"username":"cached_user","name":"Cached","url":"https://www.chess.com/member/cached_user"}"""))
        server.enqueue(MockResponse().setBody("""{"chess_blitz":{"last":{"rating":1234}}}"""))
        val first = repo.loadProfile("cached_user")
        assertTrue(first is LoadOutcome.Fresh)
        assertEquals("cached_user", (first as LoadOutcome.Fresh).data.username)
        assertEquals(1234, first.data.ratings["blitz"])
        assertTrue(dao.entries.keys.any { it == "profile:cached_user" })

        // Next call gets a server error; the repository must serve the saved profile offline.
        server.enqueue(MockResponse().setResponseCode(500))
        server.enqueue(MockResponse().setResponseCode(500))
        val second = repo.loadProfile("cached_user")
        assertTrue("Expected cached outcome but got $second", second is LoadOutcome.Cached)
        second as LoadOutcome.Cached
        assertEquals("cached_user", second.data.username)
        assertEquals(1234, second.data.ratings["blitz"])
        assertTrue(second.warning.isNotBlank())
    }

    @Test
    fun cachesFetchedMonthlyGamesForOfflineBrowsing() = runBlocking {
        val pgn = "[Event \"Live Chess\"]\n[White \"cached_user\"]\n[Black \"opp\"]\n[Result \"1-0\"]\n\n1. e4 e5 1-0"
            .replace("\n", "\\n").replace("\"", "\\\"")
        val body = """{"games":[{"url":"https://www.chess.com/game/live/9","pgn":"$pgn","time_class":"blitz","time_control":"180","uuid":"u-9","end_time":1705341600,"white":{"username":"cached_user","rating":1400,"result":"win"},"black":{"username":"opp","rating":1410,"result":"resigned"}}]}"""
        server.enqueue(MockResponse().setBody(body))
        val first = repo.loadGames("cached_user", 2024, 1)
        assertTrue(first is LoadOutcome.Fresh)
        assertEquals(1, (first as LoadOutcome.Fresh).data.size)
        assertEquals("e4", first.data[0].moves.first().san)

        server.enqueue(MockResponse().setResponseCode(503))
        val second = repo.loadGames("cached_user", 2024, 1)
        assertTrue(second is LoadOutcome.Cached)
        second as LoadOutcome.Cached
        assertEquals(1, second.data.size)
        assertEquals("chesscom", second.data[0].source)
        assertEquals("cached_user", second.data[0].sourceUsername)
    }

    @Test
    fun doesNotInventCachedDataForUnknownUsers() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(404))
        server.enqueue(MockResponse().setResponseCode(404))
        val outcome = repo.loadProfile("never_seen")
        assertTrue(outcome is LoadOutcome.Failure)
        assertEquals("not_found", (outcome as LoadOutcome.Failure).kind)
    }
}
