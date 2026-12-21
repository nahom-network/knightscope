package com.knightscope.mobile

import com.knightscope.mobile.data.remote.ChessComApi
import com.knightscope.mobile.data.remote.ChessComException
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.TimeUnit

class ChessComApiTest {
    private lateinit var server: MockWebServer
    private lateinit var api: ChessComApi

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        api = ChessComApi(baseUrl = server.url("/pub").toString())
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private fun samplePgn(resultHeader: String = "1-0"): String = """
        [Event "Live Chess"]
        [Site "Chess.com"]
        [Date "2024.01.15"]
        [Round "-"]
        [White "test_user"]
        [Black "opponent"]
        [Result "$resultHeader"]
        [CurrentPosition "rnbqkb1r/pppp1ppp/5n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"]
        [ECO "C20"]
        [TimeControl "600"]
        [UTCDate "2024.01.15"]
        [UTCTime "18:00:00"]

        1. e4 e5 2. Bc4 Nf6 3. Qh5 $resultHeader
    """.trimIndent()

    @Test
    fun fetchesPlayerAndStatsStraightFromApiHost() {
        server.enqueue(MockResponse().setBody("""{"username":"Test_User","name":"Test User","title":"NM","avatar":"https://images.chesscomfiles.com/a.png","country":"https://api.chess.com/pub/country/US","location":"Earth","followers":42,"joined":1500000000,"last_online":1700000000,"url":"https://www.chess.com/member/test_user"}"""))
        server.enqueue(MockResponse().setBody("""{"chess_blitz":{"last":{"rating":1620},"best":{"rating":1700}},"chess_rapid":{"last":{"rating":1805},"best":{"rating":1850}},"tactics":{"rating":2100}}"""))
        val profile = kotlinx.coroutines.runBlocking { api.fetchPlayer("@Test_User") }
        assertEquals("Test_User", profile.username)
        assertEquals("NM", profile.title)
        assertEquals("US", profile.countryCode)
        assertEquals(1620, profile.ratings["blitz"])
        assertEquals(1805, profile.ratings["rapid"])
        assertEquals(2100, profile.ratings["tactics"])
        assertEquals(42, profile.followers)
        kotlinx.coroutines.runBlocking {
            // Drain via runBlocking test body already awaited; verify recorded requests.
        }
        val first = server.takeRequest(1, TimeUnit.SECONDS)!!
        assertEquals("/pub/player/Test_User", first.path)
        assertTrue(first.getHeader("User-Agent")!!.startsWith("KnightScope-Android/"))
        val second = server.takeRequest(1, TimeUnit.SECONDS)!!
        assertEquals("/pub/player/Test_User/stats", second.path)
    }

    @Test
    fun parsesArchivesNewestFirst() {
        server.enqueue(MockResponse().setBody("""{"archives":["https://api.chess.com/pub/player/test/games/2023/12","https://api.chess.com/pub/player/test/games/2024/02","https://api.chess.com/pub/player/test/games/2024/01"]}"""))
        val archives = kotlinx.coroutines.runBlocking { api.fetchArchives("test") }
        assertEquals(3, archives.size)
        assertEquals(2024 to 2, archives[0].year to archives[0].month)
        assertEquals(2024 to 1, archives[1].year to archives[1].month)
        assertEquals(2023 to 12, archives[2].year to archives[2].month)
        assertEquals("Feb 2024", archives[0].label)
    }

    @Test
    fun convertsMonthlyChessComGamesToLocalGames() {
        val pgn = samplePgn().replace("\n", "\\n").replace("\"", "\\\"")
        server.enqueue(MockResponse().setBody("""{"games":[{"url":"https://www.chess.com/game/live/1","pgn":"$pgn","time_control":"600","time_class":"rapid","rated":true,"rules":"chess","end_time":1705341600,"uuid":"abc-123","white":{"username":"test_user","rating":1500,"result":"win"},"black":{"username":"opponent","rating":1520,"result":"resigned"},"eco":"C20"}]}"""))
        val result = kotlinx.coroutines.runBlocking { api.fetchGames("test_user", 2024, 1) }
        assertEquals(1, result.games.size)
        val game = result.games[0]
        assertEquals("chesscom-abc-123", game.id)
        assertEquals("chesscom", game.source)
        assertEquals("1-0", game.result)
        assertEquals("white", game.playerColor)
        assertEquals("rapid", game.timeClass)
        assertEquals(1500, game.whiteRating)
        assertEquals(1520, game.blackRating)
        assertEquals(5, game.moves.size)
        assertEquals("Qh5", game.moves.last().san)
        assertEquals(1705341600000L, game.playedAt)
        assertEquals("2024/01", result.archive.url.takeLast(7))
        val request = server.takeRequest(1, TimeUnit.SECONDS)!!
        assertEquals("/pub/player/test_user/games/2024/01", request.path)
    }

    @Test
    fun handlesNotFoundRateLimitAndInvalidUsername() {
        server.enqueue(MockResponse().setResponseCode(404).setBody("""{"message":"not found"}"""))
        try {
            kotlinx.coroutines.runBlocking { api.fetchPlayer("nobody") }
            throw AssertionError("Expected exception")
        } catch (e: ChessComException) {
            assertEquals(404, e.statusCode)
            assertEquals("not_found", e.kind)
        }
        server.enqueue(MockResponse().setResponseCode(429))
        try {
            kotlinx.coroutines.runBlocking { api.fetchArchives("someone") }
            throw AssertionError("Expected exception")
        } catch (e: ChessComException) {
            assertEquals("rate_limited", e.kind)
        }
        try {
            kotlinx.coroutines.runBlocking { api.fetchPlayer("bad name!") }
            throw AssertionError("Expected exception")
        } catch (e: ChessComException) {
            assertEquals("invalid_username", e.kind)
            assertEquals(0, e.statusCode)
        }
    }

    @Test
    fun usernameNormalizationAndValidation() {
        assertEquals("hikaru", ChessComApi.normalizeUsername(" @hikaru "))
        assertEquals(null, ChessComApi.validateUsername("hikaru_1"))
        assertNotNull(ChessComApi.validateUsername(""))
        assertNotNull(ChessComApi.validateUsername("a"))
        assertNotNull(ChessComApi.validateUsername("bad name"))
    }
}
