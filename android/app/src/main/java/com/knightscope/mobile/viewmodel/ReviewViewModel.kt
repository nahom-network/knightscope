package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.AnalysisRecord
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.data.repo.AppContainer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean

data class ReviewUiState(
    val loading: Boolean = true,
    val game: GameData? = null,
    val record: AnalysisRecord? = null,
    val currentPly: Int = 0,
    val orientation: Color = Color.WHITE,
    val analyzing: Boolean = false,
    val progress: Double = 0.0,
    val stage: String = "",
    val error: String? = null
)

class ReviewViewModel(private val container: AppContainer, private val gameId: String) : ViewModel() {
    private val _state = MutableStateFlow(ReviewUiState())
    val state = _state.asStateFlow()
    private var analysisJob: Job? = null
    private var stopFlag: AtomicBoolean? = null
    private var autoStarted = false

    init {
        viewModelScope.launch {
            container.repository.observeAnalysis(gameId).collect { record ->
                _state.update { it.copy(record = record) }
            }
        }
        viewModelScope.launch {
            val game = withContext(Dispatchers.IO) { container.repository.getGame(gameId) }
            if (game == null) {
                _state.update { it.copy(loading = false, error = "Game not found in your library.") }
            } else {
                _state.update {
                    it.copy(loading = false, game = game, orientation = game.playerSide ?: Color.WHITE)
                }
            }
        }
    }

    fun selectPly(ply: Int) {
        val game = _state.value.game ?: return
        _state.update { it.copy(currentPly = ply.coerceIn(0, game.lastPly)) }
    }

    fun step(delta: Int) = selectPly(_state.value.currentPly + delta)
    fun flipBoard() = _state.update { it.copy(orientation = it.orientation.opposite()) }

    fun startAnalysis(auto: Boolean = false) {
        val s = _state.value
        val game = s.game ?: return
        if (s.analyzing) return
        if (auto && autoStarted) return
        autoStarted = true
        val preset = s.record?.preset?.let { com.knightscope.mobile.chess.AnalysisPreset.fromKey(it) } ?: com.knightscope.mobile.chess.AnalysisPreset.NORMAL
        val seed = s.record?.takeIf { it.status != "complete" && it.preset == preset.key }
        val flag = AtomicBoolean(false)
        stopFlag = flag
        _state.update { it.copy(analyzing = true, progress = 0.0, stage = "Starting review…", error = null) }
        analysisJob = viewModelScope.launch {
            var lastSaved = 0L
            val result = withContext(Dispatchers.Default) {
                container.analyzer.analyze(
                    game = game,
                    preset = preset,
                    seed = seed,
                    onProgress = { progress, stage, rec ->
                        _state.update { it.copy(progress = progress, stage = stage, record = rec) }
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
            _state.update { it.copy(analyzing = false, progress = result.progress, stage = result.stage, record = result) }
        }
    }

    fun cancelAnalysis() {
        stopFlag?.set(true)
    }

    override fun onCleared() {
        stopFlag?.set(true)
        analysisJob?.cancel()
        super.onCleared()
    }
}
