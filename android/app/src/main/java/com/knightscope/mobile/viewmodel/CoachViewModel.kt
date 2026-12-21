package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.BotLevel
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.ClassificationOutcome
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineOptions
import com.knightscope.mobile.chess.EngineResult
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.chess.MoveClassifier
import com.knightscope.mobile.chess.MoveRecord
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.data.repo.AppContainer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.random.Random

data class CoachFeedback(
    val id: Long = System.nanoTime(),
    val title: String,
    val message: String,
    val classification: String? = null,
    val betterMove: String? = null,
    val line: List<String> = emptyList()
)

data class CoachUiState(
    val level: BotLevel = BotLevel.CLUB,
    val playerColor: Color = Color.WHITE,
    val started: Boolean = false,
    val moves: List<MoveRecord> = emptyList(),
    val currentFen: String = START_FEN,
    val selectedSquare: Int? = null,
    val legalTargets: Set<Int> = emptySet(),
    val pendingPromotion: Pair<Int, Int>? = null,
    val thinking: Boolean = false,
    val feedback: CoachFeedback? = null,
    val moveClasses: Map<Int, String> = emptyMap(),
    val gameOver: Boolean = false,
    val resultTitle: String? = null,
    val statusText: String = "Your move",
    val saving: Boolean = false,
    val savedGameId: String? = null
)

class CoachViewModel(private val container: AppContainer) : ViewModel() {
    private val _state = MutableStateFlow(CoachUiState())
    val state = _state.asStateFlow()
    private var gameToken = 0L

    fun setLevel(level: BotLevel) {
        if (!_state.value.started) _state.update { it.copy(level = level) }
    }

    fun setPlayerColor(color: Color) {
        if (!_state.value.started) _state.update { it.copy(playerColor = color) }
    }

    fun startGame() {
        val s = _state.value
        gameToken++
        val token = gameToken
        _state.value = CoachUiState(level = s.level, playerColor = s.playerColor, started = true, statusText = "Your move")
        if (s.playerColor == Color.BLACK) {
            viewModelScope.launch {
                delay(450)
                if (token == gameToken) botTurn(token, START_FEN)
            }
        }
    }

    fun backToSetup() {
        gameToken++
        val s = _state.value
        _state.value = CoachUiState(level = s.level, playerColor = s.playerColor, started = false)
    }

    fun onSquareTap(square: Int) {
        val s = _state.value
        if (!s.started || s.thinking || s.gameOver || s.pendingPromotion != null) return
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        if (pos.turn != s.playerColor) return
        val selected = s.selectedSquare
        if (selected != null && s.legalTargets.contains(square)) {
            attemptPlayerMove(selected, square, null)
            return
        }
        val piece = pos.pieceAt(square)
        if (piece != null && piece.color == s.playerColor) {
            val targets = pos.legalMovesFrom(square).map { it.to }.toSet()
            _state.update { it.copy(selectedSquare = square, legalTargets = targets) }
        } else {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
        }
    }

    fun onMoveAttempt(from: Int, to: Int) {
        val s = _state.value
        if (!s.started || s.thinking || s.gameOver) return
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        if (pos.turn != s.playerColor) return
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        if (candidates.isEmpty()) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        if (candidates.any { it.promotion != null }) {
            _state.update { it.copy(pendingPromotion = from to to) }
            return
        }
        attemptPlayerMove(from, to, null)
    }

    fun choosePromotion(type: PieceType?) {
        val pending = _state.value.pendingPromotion ?: return
        _state.update { it.copy(pendingPromotion = null) }
        if (type != null) attemptPlayerMove(pending.first, pending.second, type)
    }

    private fun attemptPlayerMove(from: Int, to: Int, promotion: PieceType?) {
        val s = _state.value
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        val move = if (promotion != null) candidates.firstOrNull { it.promotion == promotion }
        else candidates.firstOrNull { it.promotion == null } ?: candidates.firstOrNull { it.promotion == PieceType.QUEEN }
        if (move == null) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        val turn = pos.turn
        val moveNo = pos.fullmoveNumber
        val fenBefore = pos.fen()
        val san = pos.moveToSan(move)
        pos.makeMoveUnchecked(move)
        val rec = MoveRecord(s.moves.size, moveNo, if (turn == Color.WHITE) "w" else "b", move.uci(), san, fenBefore, pos.fen())
        val token = gameToken
        _state.update {
            it.copy(
                moves = it.moves + rec, currentFen = rec.fenAfter, selectedSquare = null, legalTargets = emptySet(),
                pendingPromotion = null, thinking = true, feedback = null, statusText = "Grading your move…"
            )
        }
        gradePlayerMove(rec, s.playerColor, token)
    }

    private fun gradePlayerMove(rec: MoveRecord, playerColor: Color, token: Long) {
        viewModelScope.launch {
            val data = withContext(Dispatchers.Default) {
                val beforePos = ChessPosition.fromFen(rec.fenBefore)
                val beforeRes = container.engine.analyzePosition(beforePos, EngineOptions(depth = 3, movetimeMs = 420, multiPv = 3))
                val afterPos = ChessPosition.fromFen(rec.fenAfter)
                val afterRes = container.engine.analyzePosition(afterPos, EngineOptions(depth = 3, movetimeMs = 280, multiPv = 1))
                val evalBefore = EvalMath.whiteEvalFromEngine(beforeRes.scoreCp, beforeRes.mateIn, beforePos.turn)
                val evalAfter = EvalMath.whiteEvalFromEngine(afterRes.scoreCp, afterRes.mateIn, afterPos.turn)
                val outcome = MoveClassifier.classify(
                    ply = rec.ply,
                    color = playerColor,
                    san = rec.san,
                    uci = rec.uci,
                    fenBefore = rec.fenBefore,
                    fenAfter = rec.fenAfter,
                    evalBefore = evalBefore,
                    evalAfter = evalAfter,
                    linesBefore = beforeRes.lines,
                    bestMoveUciInput = beforeRes.bestMoveUci
                )
                Triple(beforeRes, afterRes, outcome)
            }
            if (token != gameToken) return@launch
            val (beforeRes, _, outcome) = data
            val fb = buildFeedback(rec.san, outcome, beforeRes)
            _state.update {
                it.copy(
                    moveClasses = it.moveClasses + (rec.ply to outcome.classification),
                    feedback = fb
                )
            }
            val afterPos = try { ChessPosition.fromFen(rec.fenAfter) } catch (_: Exception) { null }
            if (afterPos != null && afterPos.isGameOver()) {
                finishGame(afterPos)
                return@launch
            }
            delay(280)
            if (token != gameToken) return@launch
            botTurn(token, rec.fenAfter)
        }
    }

    private suspend fun botTurn(token: Long, fen: String) {
        val s = _state.value
        _state.update { it.copy(thinking = true, statusText = "${s.level.label} bot is thinking…", selectedSquare = null, legalTargets = emptySet()) }
        val pos = try { ChessPosition.fromFen(fen) } catch (_: Exception) { null } ?: return
        val chosen = withContext(Dispatchers.Default) { chooseBotMove(pos, s.level) }
        if (token != gameToken) return
        if (chosen == null) {
            finishGame(pos)
            return
        }
        val p = ChessPosition.fromFen(fen)
        val turn = p.turn
        val moveNo = p.fullmoveNumber
        val fenBefore = p.fen()
        val san = p.moveToSan(chosen)
        p.makeMoveUnchecked(chosen)
        val botRec = MoveRecord(_state.value.moves.size, moveNo, if (turn == Color.WHITE) "w" else "b", chosen.uci(), san, fenBefore, p.fen())
        val over = p.isGameOver()
        _state.update {
            it.copy(
                moves = it.moves + botRec,
                currentFen = botRec.fenAfter,
                thinking = false,
                statusText = if (over) "Game over" else "Your move"
            )
        }
        if (over) finishGame(p)
    }

    private fun chooseBotMove(pos: ChessPosition, level: BotLevel): com.knightscope.mobile.chess.Move? {
        val legal = pos.legalMoves()
        if (legal.isEmpty()) return null
        val options = EngineOptions(depth = level.depth, movetimeMs = level.movetimeMs, multiPv = 4)
        val result = container.engine.analyzePosition(pos, options)
        val candidates = result.lines.mapNotNull { line -> line.pv.firstOrNull()?.let { pos.moveFromUci(it) } }
            .distinctBy { it.uci() }
        return when (level) {
            BotLevel.BEGINNER -> when {
                candidates.isEmpty() -> legal.random()
                Random.nextDouble() < 0.22 -> legal.random()
                else -> candidates.take(4).random()
            }
            BotLevel.CLUB -> when {
                candidates.isEmpty() -> legal.random()
                candidates.size > 1 && Random.nextDouble() < 0.22 -> candidates[1]
                else -> candidates.first()
            }
            BotLevel.STRONG -> candidates.firstOrNull() ?: legal.first()
        }
    }

    private fun buildFeedback(san: String, outcome: ClassificationOutcome, beforeRes: EngineResult): CoachFeedback {
        val meta = MoveClass.meta(outcome.classification)
        val bestSan = outcome.bestMoveSan ?: beforeRes.lines.firstOrNull()?.pvSan?.firstOrNull()
        val line = beforeRes.lines.firstOrNull()?.pvSan?.take(7) ?: emptyList()
        val title: String
        val prefix: String
        when (outcome.classification) {
            MoveClass.BRILLIANT -> { title = "Brilliant sacrifice!"; prefix = "That's a stunning find. " }
            MoveClass.GREAT -> { title = "Only move — great find!"; prefix = "You found the one move that keeps everything together. " }
            MoveClass.BEST -> { title = "Top move"; prefix = "Spot on. " }
            MoveClass.EXCELLENT -> { title = "Excellent"; prefix = "Very clean. " }
            MoveClass.GOOD -> { title = "Solid move"; prefix = "That's playable. " }
            MoveClass.INACCURACY -> { title = "A little loose"; prefix = "Careful — that gives away a bit of ground. " }
            MoveClass.MISTAKE -> { title = "That slips"; prefix = "Hmm, that changes the picture. " }
            MoveClass.BLUNDER -> { title = "Ouch — a blunder!"; prefix = "That one is going to sting. " }
            MoveClass.MISSED_WIN -> { title = "You let a win slip!"; prefix = "So close! You had the game in your hands. " }
            MoveClass.MISSED_OPPORTUNITY -> { title = "Chance missed"; prefix = "There was a bigger idea on the board. " }
            MoveClass.FORCED -> { title = "Forced move"; prefix = "Nothing else was legal. " }
            else -> { title = meta.label; prefix = "" }
        }
        val better = if (bestSan != null && bestSan != san && MoveClass.isNegative(outcome.classification)) {
            "Better was $bestSan."
        } else if (bestSan != null && MoveClass.isNegative(outcome.classification)) {
            "The engine liked $bestSan."
        } else ""
        val message = buildString {
            append(prefix)
            append(outcome.explanation)
            if (better.isNotEmpty()) { append(' '); append(better) }
        }
        return CoachFeedback(
            title = title,
            message = message,
            classification = outcome.classification,
            betterMove = bestSan,
            line = line
        )
    }

    private fun finishGame(pos: ChessPosition) {
        val title: String
        val resultText: String
        when {
            pos.isCheckmate() -> {
                val winner = pos.turn.opposite()
                val botWon = winner != _state.value.playerColor
                title = if (botWon) "Checkmate — the bot wins this one." else "Checkmate — you win!"
                resultText = if (winner == Color.WHITE) "1-0" else "0-1"
            }
            pos.isStalemate() -> { title = "Stalemate — it's a draw."; resultText = "1/2-1/2" }
            pos.isInsufficientMaterial() -> { title = "Draw — insufficient material."; resultText = "1/2-1/2" }
            pos.isFiftyMoveRule() -> { title = "Draw — fifty-move rule."; resultText = "1/2-1/2" }
            else -> { title = "Game over."; resultText = "1/2-1/2" }
        }
        _state.update {
            it.copy(gameOver = true, thinking = false, resultTitle = title, statusText = title)
        }
    }

    fun saveGameToLibrary(onSaved: (String) -> Unit = {}) {
        val s = _state.value
        if (s.moves.isEmpty() || s.saving) return
        _state.update { it.copy(saving = true) }
        viewModelScope.launch {
            val finalPos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { null }
            val result = if (s.gameOver && finalPos != null) finalPos.resultText() else "*"
            val whiteName = if (s.playerColor == Color.WHITE) "You" else "${s.level.label} Bot"
            val blackName = if (s.playerColor == Color.BLACK) "You" else "${s.level.label} Bot"
            val opening = container.openingBook.detect(s.moves.map { it.uci }, s.moves.map { it.san })
            val now = System.currentTimeMillis()
            val game = GameData(
                id = GameData.newId("coach"),
                source = "coach",
                startFen = START_FEN,
                moves = s.moves,
                white = whiteName,
                black = blackName,
                result = result,
                eco = opening?.eco ?: "",
                opening = opening?.name ?: "",
                playedAt = now,
                createdAt = now,
                updatedAt = now,
                playerColor = if (s.playerColor == Color.WHITE) "white" else "black",
                event = "Coach Arena"
            )
            val saved = withContext(Dispatchers.IO) { container.repository.saveGame(game) }
            _state.update { it.copy(saving = false, savedGameId = saved.id) }
            onSaved(saved.id)
        }
    }

    fun clearSavedFlag() = _state.update { it.copy(savedGameId = null) }
}
