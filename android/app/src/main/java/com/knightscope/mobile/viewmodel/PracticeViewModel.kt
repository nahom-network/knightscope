package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.AnalysisRecord
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineOptions
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.MoveAnalysis
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.chess.MoveClassifier
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.data.repo.AppContainer
import com.knightscope.mobile.data.repo.PracticeProgress
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class PracticeFeedback(
    val title: String,
    val message: String,
    val classification: String? = null,
    val betterMove: String? = null,
    val line: List<String> = emptyList()
)

data class PracticeUiState(
    val loading: Boolean = true,
    val game: GameData? = null,
    val record: AnalysisRecord? = null,
    val mistakes: List<MoveAnalysis> = emptyList(),
    val color: Color = Color.WHITE,
    val index: Int = 0,
    val fen: String = START_FEN,
    val orientation: Color = Color.WHITE,
    val selectedSquare: Int? = null,
    val legalTargets: Set<Int> = emptySet(),
    val pendingPromotion: Pair<Int, Int>? = null,
    val feedback: PracticeFeedback? = null,
    val evaluating: Boolean = false,
    val solvedCurrent: Boolean = false,
    val showSolution: Boolean = false,
    val attemptsThis: Int = 0,
    val progress: PracticeProgress = PracticeProgress(),
    val finishedAll: Boolean = false,
    val error: String? = null
)

class PracticeViewModel(private val container: AppContainer, private val gameId: String) : ViewModel() {
    private val _state = MutableStateFlow(PracticeUiState())
    val state = _state.asStateFlow()

    init {
        load()
    }

    private fun load() {
        viewModelScope.launch {
            val game = withContext(Dispatchers.IO) { container.repository.getGame(gameId) }
            val record = withContext(Dispatchers.IO) { container.repository.getAnalysis(gameId) }
            val progress = withContext(Dispatchers.IO) { container.repository.getPractice(gameId) }
            if (game == null) {
                _state.update { it.copy(loading = false, error = "Game not found.") }
                return@launch
            }
            if (record == null || !record.isComplete) {
                _state.update { it.copy(loading = false, game = game, record = record, error = "Complete a game review first to practice mistakes.") }
                return@launch
            }
            var color = game.playerSide ?: Color.WHITE
            var mistakes = record.mistakesFor(color)
            if (mistakes.isEmpty()) {
                val other = color.opposite()
                val otherMistakes = record.mistakesFor(other)
                if (otherMistakes.isNotEmpty()) {
                    color = other
                    mistakes = otherMistakes
                }
            }
            _state.update {
                it.copy(
                    loading = false, game = game, record = record, color = color, mistakes = mistakes,
                    progress = progress, index = 0, finishedAll = mistakes.isEmpty()
                )
            }
            if (mistakes.isNotEmpty()) loadCurrentPosition()
        }
    }

    private fun loadCurrentPosition() {
        val s = _state.value
        val mistake = s.mistakes.getOrNull(s.index)
        if (mistake == null) {
            _state.update { it.copy(finishedAll = true) }
            return
        }
        _state.update {
            it.copy(
                fen = mistake.fenBefore, orientation = s.color, selectedSquare = null, legalTargets = emptySet(),
                pendingPromotion = null, feedback = null, evaluating = false, solvedCurrent = false,
                showSolution = false, attemptsThis = 0
            )
        }
    }

    fun switchColor(color: Color) {
        if (_state.value.evaluating) return
        val record = _state.value.record ?: return
        val mistakes = record.mistakesFor(color)
        _state.update {
            it.copy(
                color = color, mistakes = mistakes, index = 0, finishedAll = mistakes.isEmpty(),
                feedback = null, solvedCurrent = false, showSolution = false, attemptsThis = 0
            )
        }
        if (mistakes.isNotEmpty()) loadCurrentPosition()
    }

    fun previous() {
        val s = _state.value
        if (s.index > 0) {
            _state.update { it.copy(index = it.index - 1, finishedAll = false) }
            loadCurrentPosition()
        }
    }

    fun next() {
        val s = _state.value
        if (s.index + 1 < s.mistakes.size) {
            _state.update { it.copy(index = it.index + 1) }
            loadCurrentPosition()
        } else {
            _state.update { it.copy(finishedAll = true) }
        }
    }

    fun restart() {
        _state.update { it.copy(index = 0, finishedAll = false) }
        loadCurrentPosition()
    }

    fun clearFeedback() {
        _state.update { it.copy(feedback = null, selectedSquare = null, legalTargets = emptySet()) }
    }

    fun onSquareTap(square: Int) {
        val s = _state.value
        if (s.evaluating || s.solvedCurrent || s.showSolution || s.finishedAll) return
        val pos = try { ChessPosition.fromFen(s.fen) } catch (_: Exception) { return }
        val selected = s.selectedSquare
        if (selected != null && s.legalTargets.contains(square)) {
            attempt(selected, square, null)
            return
        }
        val piece = pos.pieceAt(square)
        if (piece != null && piece.color == pos.turn) {
            val targets = pos.legalMovesFrom(square).map { it.to }.toSet()
            _state.update { it.copy(selectedSquare = square, legalTargets = targets) }
        } else {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
        }
    }

    fun onMoveAttempt(from: Int, to: Int) {
        val s = _state.value
        if (s.evaluating || s.solvedCurrent || s.showSolution || s.finishedAll) return
        val pos = try { ChessPosition.fromFen(s.fen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        if (candidates.isEmpty()) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        if (candidates.any { it.promotion != null }) {
            _state.update { it.copy(pendingPromotion = from to to) }
            return
        }
        attempt(from, to, null)
    }

    fun choosePromotion(type: PieceType?) {
        val pending = _state.value.pendingPromotion ?: return
        _state.update { it.copy(pendingPromotion = null) }
        if (type != null) attempt(pending.first, pending.second, type)
    }

    private fun attempt(from: Int, to: Int, promotion: PieceType?) {
        val s = _state.value
        val mistake = s.mistakes.getOrNull(s.index) ?: return
        val beforeAnalysis = s.record?.positionAtPly(mistake.ply) ?: return
        val pos = try { ChessPosition.fromFen(s.fen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        val move = if (promotion != null) candidates.firstOrNull { it.promotion == promotion }
        else candidates.firstOrNull { it.promotion == null } ?: candidates.firstOrNull { it.promotion == PieceType.QUEEN }
        if (move == null) return
        val san = pos.moveToSan(move)
        val afterPos = pos.copy()
        afterPos.makeMoveUnchecked(move)
        val fenAfter = afterPos.fen()
        val attemptsBefore = s.attemptsThis
        _state.update {
            it.copy(
                evaluating = true, selectedSquare = null, legalTargets = emptySet(),
                feedback = null
            )
        }
        viewModelScope.launch {
            val result = withContext(Dispatchers.Default) {
                container.engine.analyzePosition(
                    afterPos,
                    EngineOptions(depth = 3, movetimeMs = 320, multiPv = 1)
                )
            }
            val evalAfter = EvalMath.whiteEvalFromEngine(result.scoreCp, result.mateIn, afterPos.turn)
            val outcome = MoveClassifier.classify(
                ply = mistake.ply,
                color = s.color,
                san = san,
                uci = move.uci(),
                fenBefore = mistake.fenBefore,
                fenAfter = fenAfter,
                evalBefore = beforeAnalysis.evalWhite,
                evalAfter = evalAfter,
                linesBefore = beforeAnalysis.lines,
                bestMoveUciInput = beforeAnalysis.bestMoveUci
            )
            val solved = outcome.classification in setOf(
                MoveClass.BRILLIANT, MoveClass.GREAT, MoveClass.BEST, MoveClass.EXCELLENT
            ) || outcome.cpLoss <= 25
            val bestMove = beforeAnalysis.bestMoveSan
            val bestLine = beforeAnalysis.lines.firstOrNull()?.pvSan ?: emptyList()
            val current = _state.value
            if (solved) {
                val newSolved = current.progress.solvedPlies.toSet() + mistake.ply
                val newFirst = if (attemptsBefore == 0) current.progress.firstTryPlies.toSet() + mistake.ply else current.progress.firstTryPlies.toSet()
                val newProgress = PracticeProgress(newSolved.toList(), newFirst.toList(), current.progress.attempts + 1)
                val feedback = PracticeFeedback(
                    title = "Solved — $san",
                    message = "${outcome.classification.let { MoveClass.meta(it).label }}. ${outcome.explanation} In your game you played ${mistake.san}: ${mistake.explanation}",
                    classification = outcome.classification,
                    betterMove = bestMove,
                    line = bestLine
                )
                _state.update {
                    it.copy(
                        evaluating = false, fen = fenAfter, solvedCurrent = true, attemptsThis = attemptsBefore + 1,
                        progress = newProgress, feedback = feedback
                    )
                }
                viewModelScope.launch(Dispatchers.IO) {
                    container.repository.savePractice(gameId, newProgress)
                }
            } else {
                val newProgress = current.progress.copy(attempts = current.progress.attempts + 1)
                val feedback = PracticeFeedback(
                    title = "Not quite — try again",
                    message = "$san is ${MoveClass.meta(outcome.classification).label.lowercase()}. ${outcome.explanation}",
                    classification = outcome.classification,
                    betterMove = null,
                    line = emptyList()
                )
                _state.update {
                    it.copy(
                        evaluating = false, attemptsThis = attemptsBefore + 1, progress = newProgress,
                        feedback = feedback, selectedSquare = null, legalTargets = emptySet()
                    )
                }
                viewModelScope.launch(Dispatchers.IO) { container.repository.savePractice(gameId, newProgress) }
            }
        }
    }

    fun showSolution() {
        val s = _state.value
        if (s.evaluating || s.solvedCurrent) return
        val mistake = s.mistakes.getOrNull(s.index) ?: return
        val beforeAnalysis = s.record?.positionAtPly(mistake.ply) ?: return
        val bestUci = beforeAnalysis.bestMoveUci
        val bestSan = beforeAnalysis.bestMoveSan ?: bestUci ?: "the engine move"
        var newFen = s.fen
        if (bestUci != null) {
            val pos = try { ChessPosition.fromFen(s.fen) } catch (_: Exception) { null }
            if (pos != null) {
                pos.applyUci(bestUci)?.let { newFen = pos.fen() }
            }
        }
        val feedback = PracticeFeedback(
            title = "Best move: $bestSan",
            message = "In the game you played ${mistake.san} — ${mistake.explanation}",
            classification = null,
            betterMove = bestSan,
            line = beforeAnalysis.lines.firstOrNull()?.pvSan ?: listOf(bestSan)
        )
        _state.update {
            it.copy(
                fen = newFen, showSolution = true, feedback = feedback, selectedSquare = null,
                legalTargets = emptySet(), pendingPromotion = null
            )
        }
    }
}
