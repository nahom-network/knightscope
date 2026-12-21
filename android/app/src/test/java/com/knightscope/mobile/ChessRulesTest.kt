package com.knightscope.mobile

import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.MoveFlag
import com.knightscope.mobile.chess.PgnParser
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.chess.buildGameFromMoves
import com.knightscope.mobile.chess.squareFromName
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChessRulesTest {

    private fun perft(fen: String, depth: Int): Long = ChessPosition.fromFen(fen).perft(depth)

    @Test
    fun startPositionPerft() {
        assertTrue(ChessPosition.fromFen(START_FEN).legalMoves().size == 20)
        assertEquals(20L, perft(START_FEN, 1))
        assertEquals(400L, perft(START_FEN, 2))
        assertEquals(8902L, perft(START_FEN, 3))
        assertEquals(197281L, perft(START_FEN, 4))
    }

    @Test
    fun kiwipetePerft() {
        val fen = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"
        assertEquals(48L, perft(fen, 1))
        assertEquals(2039L, perft(fen, 2))
        assertEquals(97862L, perft(fen, 3))
    }

    @Test
    fun edgePositionsPerft() {
        assertEquals(14L, perft("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 1))
        assertEquals(191L, perft("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 2))
        assertEquals(2812L, perft("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 3))
        assertEquals(44L, perft("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 1))
        assertEquals(1486L, perft("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 2))
        assertEquals(62379L, perft("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3))
    }

    @Test
    fun fenRoundTripAndValidation() {
        val pos = ChessPosition.fromFen(START_FEN)
        assertEquals(START_FEN, pos.fen())
        val kiwipete = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"
        assertEquals(kiwipete, ChessPosition.fromFen(kiwipete).fen())
        assertFalse(ChessPosition.isValidFen("not a fen"))
        assertFalse(ChessPosition.isValidFen("8/8/8/8/8/8/8/8 w - - 0 1"))
        assertFalse(ChessPosition.isValidFen("8/8/8/8/8/8/4k3/4K3 w - - 0 1"))
        assertTrue(ChessPosition.isValidFen(START_FEN))
    }

    @Test
    fun castlingSanAndExecution() {
        val pos = ChessPosition.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")
        val castle = pos.moveFromSan("O-O")
        assertNotNull(castle)
        assertEquals(MoveFlag.KING_CASTLE, castle!!.flag)
        pos.makeMoveUnchecked(castle)
        assertEquals("r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1", pos.fen())
        val undoMove = pos.legalMoves().first { it.uci() == "e8c8" }
        pos.makeMoveUnchecked(undoMove)
        assertEquals("2kr3r/8/8/8/8/8/8/R4RK1 w - - 2 2", pos.fen())
    }

    @Test
    fun enPassantAndPromotion() {
        val pos = ChessPosition.fromFen("8/8/8/3pP3/8/8/8/4K2k w - d6 0 1")
        val ep = pos.moveFromSan("exd6")
        assertNotNull(ep)
        assertEquals(MoveFlag.EN_PASSANT, ep!!.flag)
        pos.makeMoveUnchecked(ep)
        assertNull(pos.pieceAt(squareFromName("d5")!!))
        assertEquals('P', pos.pieceAt(squareFromName("d6")!!)!!.fen.uppercaseChar())

        val promo = ChessPosition.fromFen("8/P7/8/8/8/8/8/4K2k w - - 0 1")
        val move = promo.moveFromSan("a8=Q+")
        assertNotNull(move)
        assertEquals(PieceType.QUEEN, move!!.promotion)
        promo.makeMoveUnchecked(move)
        assertEquals(PieceType.QUEEN, promo.pieceAt(squareFromName("a8")!!)!!.type)
    }

    @Test
    fun checkmateAndStalemate() {
        val mate = ChessPosition.fromFen("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")
        assertTrue(mate.isCheckmate())
        assertTrue(mate.isGameOver())
        assertEquals("0-1", mate.resultText())
        val stale = ChessPosition.fromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
        assertTrue(stale.isStalemate())
        assertFalse(stale.isCheckmate())
        assertEquals("1/2-1/2", stale.resultText())
    }

    @Test
    fun sanDisambiguation() {
        val pos = ChessPosition.fromFen("4k3/8/8/8/8/4K3/8/R6R w - - 0 1")
        val moves = pos.legalMoves().filter { it.to == squareFromName("d1") }
        assertEquals(2, moves.size)
        val sans = moves.map { pos.moveToSan(it) }.toSet()
        assertTrue(sans.contains("Rad1"))
        assertTrue(sans.contains("Rhd1"))
    }

    @Test
    fun pgnParseAndExportRoundTrip() {
        val pgn = """
            [Event "Test"]
            [White "Alice"]
            [Black "Bob"]
            [Result "1-0"]
            [ECO "C41"]
            [TimeControl "600"]

            1. e4 {best by test} e5 2. Nf3 (2. Bc4 Nf6) Nc6 3. Bb5 a6 4. Ba4 Nf6 1-0
        """.trimIndent()
        val parsed = PgnParser.parse(pgn)
        assertTrue(parsed.errors.toString(), parsed.errors.isEmpty())
        assertEquals(1, parsed.games.size)
        val game = parsed.games[0]
        assertEquals(8, game.moves.size)
        assertEquals("e4", game.moves[0].san)
        assertEquals("Bb5", game.moves[4].san)
        assertEquals("1-0", game.result)
        assertEquals("Alice", game.white)
        assertEquals("C41", game.eco)

        val exported = game.toPgn()
        val reparsed = PgnParser.parse(exported)
        assertTrue(reparsed.errors.toString(), reparsed.errors.isEmpty())
        assertEquals(game.sanMoves, reparsed.games[0].sanMoves)
        assertEquals(game.startFen, reparsed.games[0].startFen)
        assertEquals("1-0", reparsed.games[0].result)
    }

    @Test
    fun pgnMultiGameAndErrors() {
        val multi = """
            [Event "One"]
            [White "A"]
            [Black "B"]
            [Result "*"]

            1. e4 e5 2. Nf3 *

            [Event "Two"]
            [White "C"]
            [Black "D"]
            [Result "1-0"]

            1. f3 e5 2. g4 Qh4# 1-0
        """.trimIndent()
        val parsed = PgnParser.parse(multi)
        assertEquals(2, parsed.games.size)
        assertEquals(3, parsed.games[0].moves.size)
        assertEquals(4, parsed.games[1].moves.size)
        assertEquals("Qh4#", parsed.games[1].moves.last().san)

        val invalid = PgnParser.parse("[Event \"Bad\"]\n\n1. e4 e5 2. Ke3 *")
        assertTrue(invalid.games.isEmpty())
        assertTrue(invalid.errors.isNotEmpty())
    }

    @Test
    fun customStartFenPgn() {
        val fen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"
        val game = buildGameFromMoves(fen, listOf("e2e4", "e8d7"))
        assertEquals(2, game.moves.size)
        assertEquals("e4", game.moves[0].san)
        val pgn = game.toPgn()
        assertTrue(pgn.contains("[SetUp \"1\"]"))
        val reparsed = PgnParser.parse(pgn)
        assertEquals(game.sanMoves, reparsed.games[0].sanMoves)
        assertEquals(fen, reparsed.games[0].startFen)
    }

    @Test
    fun pgnParseDateHandlesUtc() {
        val game = PgnParser.parse("[UTCDate \"2024.05.06\"]\n[UTCTime \"10:20:30\"]\n\n1. e4 e5 1/2-1/2").games[0]
        assertTrue(game.playedAt > 0L)
    }
}
