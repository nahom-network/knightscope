package com.knightscope.mobile

import com.knightscope.mobile.chess.AnalysisPreset
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineLine
import com.knightscope.mobile.chess.GameAnalyzer
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.chess.MoveClassifier
import com.knightscope.mobile.chess.OpeningBook
import com.knightscope.mobile.chess.PgnParser
import com.knightscope.mobile.chess.WhiteEval
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AnalysisTest {

    @Test
    fun classifiesBestMoveAndBlunder() {
        val best = MoveClassifier.classify(
            ply = 0, color = Color.WHITE, san = "e4", uci = "e2e4",
            fenBefore = com.knightscope.mobile.chess.START_FEN,
            fenAfter = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
            evalBefore = WhiteEval(cp = 20),
            evalAfter = WhiteEval(cp = 25),
            linesBefore = listOf(
                EngineLine(multipv = 1, scoreCp = 20, depth = 4, pv = listOf("e2e4", "e7e5"), pvSan = listOf("e4", "e5")),
                EngineLine(multipv = 2, scoreCp = 10, depth = 4, pv = listOf("d2d4"), pvSan = listOf("d4"))
            ),
            bestMoveUciInput = "e2e4"
        )
        assertEquals(MoveClass.BEST, best.classification)
        assertEquals("e4", best.bestMoveSan)
        assertTrue(best.accuracy > 95.0)

        val mate = MoveClassifier.classify(
            ply = 3, color = Color.BLACK, san = "Qh4#", uci = "d8h4",
            fenBefore = "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2",
            fenAfter = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3",
            evalBefore = WhiteEval(cp = 30),
            evalAfter = WhiteEval(mate = -1, winner = Color.BLACK),
            linesBefore = listOf(
                EngineLine(multipv = 1, scoreCp = null, mateIn = 1, depth = 4, pv = listOf("d8h4"), pvSan = listOf("Qh4#")),
                EngineLine(multipv = 2, scoreCp = -30, depth = 4, pv = listOf("d7d5"), pvSan = listOf("d5"))
            ),
            bestMoveUciInput = "d8h4"
        )
        assertEquals(MoveClass.GREAT, mate.classification)
        assertEquals("Qh4#", mate.bestMoveSan)
    }

    @Test
    fun classifiesBlunderAndMissedWin() {
        val blunder = MoveClassifier.classify(
            ply = 0, color = Color.WHITE, san = "Qh5", uci = "d1h5",
            fenBefore = com.knightscope.mobile.chess.START_FEN,
            fenAfter = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
            evalBefore = WhiteEval(cp = 300),
            evalAfter = WhiteEval(cp = -350),
            linesBefore = listOf(
                EngineLine(multipv = 1, scoreCp = 300, depth = 5, pv = listOf("e2e4"), pvSan = listOf("e4")),
                EngineLine(multipv = 2, scoreCp = 280, depth = 5, pv = listOf("d2d4"), pvSan = listOf("d4"))
            ),
            bestMoveUciInput = "e2e4"
        )
        assertTrue(blunder.classification in setOf(MoveClass.BLUNDER, MoveClass.MISSED_WIN))
        assertTrue(blunder.isCritical)
        assertEquals("e4", blunder.bestMoveSan)

        val missedWin = MoveClassifier.classify(
            ply = 0, color = Color.WHITE, san = "Qh5", uci = "d1h5",
            fenBefore = com.knightscope.mobile.chess.START_FEN,
            fenAfter = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
            evalBefore = WhiteEval(cp = 500),
            evalAfter = WhiteEval(cp = 20),
            linesBefore = listOf(
                EngineLine(multipv = 1, scoreCp = 500, depth = 5, pv = listOf("e2e4"), pvSan = listOf("e4")),
                EngineLine(multipv = 2, scoreCp = 100, depth = 5, pv = listOf("d2d4"), pvSan = listOf("d4"))
            ),
            bestMoveUciInput = "e2e4"
        )
        assertEquals(MoveClass.MISSED_WIN, missedWin.classification)
    }

    @Test
    fun openingBookLoadsBundledData() {
        val json = File("src/main/assets/openings.json").readText()
        val book = OpeningBook.fromJson(json)
        assertTrue(book.size > 3000)
        val match = book.match(listOf("e2e4", "e7e5", "g1f3", "b8c6", "f1b5"))
        assertNotNull(match)
        assertTrue(match!!.name.contains("Ruy Lopez", ignoreCase = true))
    }

    @Test
    fun analyzesFoolsMateGameIntoCompleteReview() {
        val pgn = """
            [Event "Mini"]
            [White "White"]
            [Black "Black"]
            [Result "0-1"]
            [ECO "A00"]

            1. f3 e5 2. g4 Qh4# 0-1
        """.trimIndent()
        val game = PgnParser.parse(pgn, "pgn").games.first()
        val bookJson = File("src/main/assets/openings.json").readText()
        val analyzer = GameAnalyzer(openingBook = OpeningBook.fromJson(bookJson))
        val progress = ArrayList<Double>()
        val record = analyzer.analyze(game, AnalysisPreset.QUICK, onProgress = { p, _, _ -> progress.add(p) })
        assertEquals("complete", record.status)
        assertEquals(1.0, record.progress, 0.0001)
        assertEquals(5, record.positions.size)
        assertEquals(4, record.moves.size)
        assertEquals(2, record.white.moveCount)
        assertEquals(2, record.black.moveCount)
        assertEquals(4, record.white.counts.values.sum() + record.black.counts.values.sum())
        assertTrue(record.white.accuracy in 0.0..100.0)
        assertTrue(record.black.accuracy in 0.0..100.0)
        val finalMove = record.moves.last()
        assertEquals("Qh4#", finalMove.san)
        assertEquals("b", finalMove.color)
        assertTrue(
            "Mating move was graded ${finalMove.classification}",
            finalMove.classification in setOf(MoveClass.BEST, MoveClass.GREAT, MoveClass.EXCELLENT, MoveClass.BRILLIANT)
        )
        assertNotNull(record.opening)
        assertTrue(record.positions.all { it.fen.isNotBlank() })
        assertTrue(progress.isNotEmpty())
        // The last position is checkmate and must have a terminal marker or mate evaluation.
        val last = record.positions.last()
        assertNotNull(last.evalWhite.mate ?: last.evalWhite.cp)
    }
}
