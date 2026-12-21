package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.AnalysisPreset
import com.knightscope.mobile.chess.AnalysisRecord
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineLine
import com.knightscope.mobile.chess.EngineOptions
import com.knightscope.mobile.chess.EngineResult
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.chess.WhiteEval
import com.knightscope.mobile.data.repo.AppContainer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.min

data class AnalysisUiState(
    val loading: Boolean = true,
    val game: GameData? = null,
    val record: AnalysisRecord? = null,
    val currentPly: Int = 0,
    val exploreMoves: List<String> = emptyList(),
    val currentFen: String = com.knightscope.mobile.chess.START_FEN,
    val orientation: Color = Color.WHITE,
    val selectedSquare: Int? = null,
    val legalTargets: Set<Int> = emptySet(),
    val pendingPromotion: Pair<Int, Int>? = null,
    val lastMove: Pair<Int, Int>? = null,
    val liveEval: WhiteEval? = null,
    val liveLines: List<EngineLine> = emptyList(),
    val liveDepth: Int = 0,
    val liveThinking: Boolean = false,
    val liveTerminal: String? = null,
    val analyzing: Boolean = false,
    val analysisProgress: Double = 0.0,
    val analysisStage: String = "",
    val error: String? = null,
    val preferredPreset: AnalysisPreset = AnalysisPreset.NORMAL
)

class AnalysisViewModel(private val container: AppContainer, private val gameId: String) : ViewModel() {
    private val _state = MutableStateFlow(AnalysisUiState())
    val state = _state.asStateFlow()
    private var liveJob: Job? = null
    private var liveStopFlag: AtomicBoolean? = null
    private var analysisStopFlag: AtomicBoolean? = null
    private var analysisJob: Job? = null
    private var autoStarted = false

    init {
        viewModelScope.launch {
            container.settings.settings.collect { settings ->
                _state.update { it.copy(preferredPreset = settings.analysisPreset) }
            }
        }
        viewModelScope.launch {
            container.repository.observeAnalysis(gameId).collect { record ->
                _state.update { it.copy(record = record) }
            }
        }
        loadGame()
    }

    private fun loadGame() {
        viewModelScope.launch {
            val game = withContext(Dispatchers.IO) { container.repository.getGame(gameId) }
            if (game == null) {
                _state.update { it.copy(loading = false, error = "Game not found in your library.") }
                return@launch
            }
            val orientation = game.playerSide ?: Color.WHITE
            val fen = game.positionAt(0).fen()
            _state.update {
                it.copy(
                    loading = false, game = game, orientation = orientation, currentPly = 0,
                    currentFen = fen, lastMove = null
                )
            }
            scheduleLiveEval()
        }
    }

    fun startAnalysis() {
        val game = _state.value.game ?: return
        if (_state.value.analyzing) return
        analysisJob?.cancel()
        val preset = _state.value.preferredPreset
        val seed = _state.value.record?.takeIf { it.status != "complete" && it.preset == preset.key }
        val flag = AtomicBoolean(false)
        analysisStopFlag = flag
        _state.update { it.copy(analyzing = true, analysisProgress = 0.0, analysisStage = "Warming up the on-device engine…", error = null) }
        analysisJob = viewModelScope.launch {
            var lastSaved = 0L
            val result = withContext(Dispatchers.Default) {
                container.analyzer.analyze(
                    game = game,
                    preset = preset,
                    seed = seed,
                    onProgress = { progress, stage, rec ->
                        _state.update { it.copy(analysisProgress = progress, analysisStage = stage, record = rec) }
                        val now = System.currentTimeMillis()
                        if (rec.status != "running" || now - lastSaved > 900L) {
                            lastSaved = now
                            viewModelScope.launch(Dispatchers.IO) { container.repository.saveAnalysis(rec) }
                        }
                    },
                    shouldStop = { flag.get() }
                )
            }
            withContext(Dispatchers.IO) { container.repository.saveAnalysis(result) }
            _state.update {
                it.copy(
                    analyzing = false,
                    analysisProgress = result.progress,
                    analysisStage = result.stage,
                    record = result
                )
            }
            scheduleLiveEval()
        }
    }

    fun cancelAnalysis() {
        analysisStopFlag?.set(true)
        _state.update { it.copy(analysisStage = "Stopping after the current position…") }
    }

    fun maybeAutostart(autostart: Boolean) {
        if (autostart && !autoStarted && _state.value.game != null) {
            autoStarted = true
            if (_state.value.record?.isComplete != true) startAnalysis()
        }
    }

    fun goToPly(ply: Int) {
        val game = _state.value.game ?: return
        val target = ply.coerceIn(0, game.lastPly)
        val pos = game.positionAt(target)
        val fen = pos.fen()
        val lastMove = if (target > 0) squaresOf(game.moves[target - 1].uci) else null
        _state.update {
            it.copy(
                currentPly = target, exploreMoves = emptyList(), currentFen = fen,
                lastMove = lastMove, selectedSquare = null, legalTargets = emptySet(), pendingPromotion = null
            )
        }
        scheduleLiveEval()
    }

    fun step(delta: Int) = goToPly(_state.value.currentPly + delta)

    fun flipBoard() {
        _state.update { it.copy(orientation = it.orientation.opposite()) }
    }

    fun returnToGame() {
        val game = _state.value.game ?: return
        goToPly(_state.value.currentPly.coerceIn(0, game.lastPly))
    }

    fun undoExplore() {
        val s = _state.value
        if (s.exploreMoves.isEmpty()) return
        val remaining = s.exploreMoves.dropLast(1)
        val game = s.game ?: return
        val pos = game.positionAt(s.currentPly)
        for (uci in remaining) pos.applyUci(uci) ?: break
        val last = if (remaining.isNotEmpty()) squaresOf(remaining.last()) else null
        _state.update {
            it.copy(
                exploreMoves = remaining, currentFen = pos.fen(), lastMove = last,
                selectedSquare = null, legalTargets = emptySet(), pendingPromotion = null
            )
        }
        scheduleLiveEval()
    }

    fun onSquareTap(square: Int) {
        val s = _state.value
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        val selected = s.selectedSquare
        if (selected != null && s.legalTargets.contains(square)) {
            attemptMove(selected, square, null)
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
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        if (candidates.isEmpty()) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        if (candidates.any { it.promotion != null }) {
            _state.update { it.copy(pendingPromotion = from to to) }
            return
        }
        attemptMove(from, to, null)
    }

    fun choosePromotion(type: PieceType?) {
        val pending = _state.value.pendingPromotion ?: return
        _state.update { it.copy(pendingPromotion = null) }
        if (type != null) attemptMove(pending.first, pending.second, type)
    }

    private fun attemptMove(from: Int, to: Int, promotion: PieceType?) {
        val s = _state.value
        val pos = try { ChessPosition.fromFen(s.currentFen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        val move = if (promotion != null) candidates.firstOrNull { it.promotion == promotion }
        else candidates.firstOrNull { it.promotion == null } ?: candidates.firstOrNull { it.promotion == PieceType.QUEEN }
        if (move == null) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        pos.makeMoveUnchecked(move)
        _state.update {
            it.copy(
                currentFen = pos.fen(),
                exploreMoves = it.exploreMoves + move.uci(),
                selectedSquare = null, legalTargets = emptySet(),
                lastMove = from to to,
                liveLines = emptyList(), liveEval = null
            )
        }
        scheduleLiveEval()
    }

    private fun stopLive() {
        liveStopFlag?.set(true)
        liveJob?.cancel()
        liveJob = null
    }

    private fun scheduleLiveEval() {
        val s = _state.value
        val game = s.game ?: return
        val fen = s.currentFen
        stopLive()
        val stored = if (s.exploreMoves.isEmpty()) {
            s.record?.positions?.firstOrNull { it.ply == s.currentPly && it.fen == fen }
        } else null
        if (stored != null) {
            _state.update {
                it.copy(
                    liveEval = stored.evalWhite,
                    liveLines = stored.lines,
                    liveDepth = stored.depth,
                    liveThinking = false,
                    liveTerminal = stored.terminal
                )
            }
            return
        }
        val pos = try { ChessPosition.fromFen(fen) } catch (_: Exception) { return }
        val flag = AtomicBoolean(false)
        liveStopFlag = flag
        val preset = s.preferredPreset
        val options = EngineOptions(
            depth = preset.depth.coerceAtLeast(3),
            movetimeMs = min(preset.movetimeMs, 420L),
            multiPv = 3
        )
        _state.update { it.copy(liveThinking = true, liveTerminal = null) }
        liveJob = viewModelScope.launch {
            var result: EngineResult? = null
            withContext(Dispatchers.Default) {
                result = container.engine.analyzePosition(
                    pos = pos,
                    options = options,
                    onProgress = { progress ->
                        val eval = EvalMath.whiteEvalFromEngine(progress.scoreCp, progress.mateIn, pos.turn)
                        _state.update { cur ->
                            if (cur.currentFen == fen) cur.copy(liveEval = eval, liveLines = progress.lines, liveDepth = progress.depth)
                            else cur
                        }
                    },
                    shouldStop = { flag.get() }
                )
            }
            val r = result
            if (r != null && !flag.get()) {
                val eval = EvalMath.whiteEvalFromEngine(r.scoreCp, r.mateIn, pos.turn)
                _state.update { cur ->
                    if (cur.currentFen == fen) cur.copy(
                        liveEval = eval, liveLines = r.lines, liveDepth = r.depth,
                        liveThinking = false, liveTerminal = r.terminal
                    ) else cur
                }
            } else {
                _state.update { cur -> if (cur.currentFen == fen) cur.copy(liveThinking = false) else cur }
            }
        }
    }

    override fun onCleared() {
        stopLive()
        analysisStopFlag?.set(true)
        analysisJob?.cancel()
        super.onCleared()
    }

    companion object {
        fun squaresOf(uci: String): Pair<Int, Int>? {
            if (uci.length < 4) return null
            val from = com.knightscope.mobile.chess.squareFromName(uci.substring(0, 2)) ?: return null
            val to = com.knightscope.mobile.chess.squareFromName(uci.substring(2, 4)) ?: return null
            return from to to
        }
    }
}
