package com.knightscope.mobile

import com.knightscope.mobile.chess.ChessEngine
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineOptions
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.WhiteEval
import com.knightscope.mobile.chess.pvToSan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChessEngineTest {
    private val engine = ChessEngine()

    @Test
    fun findsMateInOne() {
        val fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
        val result = engine.analyze(fen, EngineOptions(depth = 4, movetimeMs = 4_000, multiPv = 1))
        assertEquals("h5f7", result.bestMoveUci)
        assertNotNull(result.mateIn)
        assertEquals(1, result.mateIn)
        assertTrue(result.completed)
        assertTrue(result.lines.isNotEmpty())
        assertEquals(listOf("Qxf7#"), pvToSan(fen, result.pv).take(1))
    }

    @Test
    fun returnsLegalMoveFromStart() {
        val result = engine.analyze(com.knightscope.mobile.chess.START_FEN, EngineOptions(depth = 2, movetimeMs = 2_000))
        assertNotNull(result.bestMoveUci)
        val pos = ChessPosition.fromFen(com.knightscope.mobile.chess.START_FEN)
        assertTrue(pos.legalMoves().any { it.uci() == result.bestMoveUci })
        assertTrue(result.depth >= 1)
        assertTrue(result.nodes > 0)
        assertTrue(result.lines.isNotEmpty())
        for (uci in result.pv) {
            assertNotNull(pos.applyUci(uci))
        }
    }

    @Test
    fun reportsTerminalPositions() {
        val mate = engine.analyze("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")
        assertEquals("checkmate", mate.terminal)
        assertEquals(null, mate.bestMoveUci)
        assertEquals(0, mate.mateIn)
        val stale = engine.analyze("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
        assertEquals("stalemate", stale.terminal)
        assertEquals(0, stale.scoreCp)
    }

    @Test
    fun multipvReturnsOrderedLines() {
        val result = engine.analyze(
            com.knightscope.mobile.chess.START_FEN,
            EngineOptions(depth = 2, movetimeMs = 3_000, multiPv = 3)
        )
        assertEquals(3, result.lines.size)
        assertEquals(listOf(1, 2, 3), result.lines.map { it.multipv })
        val scores = result.lines.map { it.mateIn ?: (it.scoreCp ?: 0) }
        assertEquals(scores.sortedDescending(), scores)
    }

    @Test
    fun respectsStopSignal() {
        var stop = false
        val result = engine.analyze(
            "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
            EngineOptions(depth = 8, movetimeMs = 10_000, multiPv = 1),
            shouldStop = { stop = true; true }
        )
        assertFalse(result.completed)
    }

    @Test
    fun evalMathMatchesReferenceFormulas() {
        val white = EvalMath.whiteEvalFromEngine(120, null, Color.WHITE)
        assertEquals(WhiteEval(cp = 120), white)
        val black = EvalMath.whiteEvalFromEngine(120, null, Color.BLACK)
        assertEquals(WhiteEval(cp = -120), black)
        val mateForBlack = EvalMath.whiteEvalFromEngine(null, 3, Color.BLACK)
        assertEquals(-3, mateForBlack.mate)
        assertEquals(Color.BLACK, mateForBlack.winner)
        assertEquals("−M3".replace("−", "-"), EvalMath.formatEval(mateForBlack))
        assertEquals("+1.35", EvalMath.formatEval(WhiteEval(cp = 135)))
        assertEquals("-0.40", EvalMath.formatEval(WhiteEval(cp = -40)))
        assertEquals(50f, EvalMath.evalBarPercent(WhiteEval(cp = 0)))
        assertEquals(100f, EvalMath.evalBarPercent(WhiteEval(mate = 2, winner = Color.WHITE)))
        assertEquals(0f, EvalMath.evalBarPercent(WhiteEval(mate = -2, winner = Color.BLACK)))
        // Symmetry of win probability
        val drop = EvalMath.winProbabilityDrop(100, 0)
        assertTrue(drop > 0)
        assertEquals(100.0, EvalMath.accuracyFromDrop(0.0), 0.01)
        assertTrue(EvalMath.accuracyFromDrop(20.0) < 100.0)
        assertEquals(150, EvalMath.cpLoss(200, 50))
        assertEquals(0, EvalMath.cpLoss(100, 200))
    }
}
