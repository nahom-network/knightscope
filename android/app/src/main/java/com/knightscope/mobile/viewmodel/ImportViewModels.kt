package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color
import com.knightscope.mobile.chess.EngineLine
import com.knightscope.mobile.chess.EngineOptions
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.GameData.Companion.newId
import com.knightscope.mobile.chess.MoveFlag
import com.knightscope.mobile.chess.PgnParser
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.chess.WhiteEval
import com.knightscope.mobile.chess.squareFromName
import com.knightscope.mobile.data.remote.ChessComArchive
import com.knightscope.mobile.data.remote.ChessComApi
import com.knightscope.mobile.data.remote.ChessComProfile
import com.knightscope.mobile.data.repo.AppContainer
import com.knightscope.mobile.data.repo.LoadOutcome
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean

data class ChessComUiState(
    val username: String = "",
    val loadingProfile: Boolean = false,
    val loadingGames: Boolean = false,
    val profile: ChessComProfile? = null,
    val archives: List<ChessComArchive> = emptyList(),
    val selectedArchive: ChessComArchive? = null,
    val games: List<GameData> = emptyList(),
    val selectedIds: Set<String> = emptySet(),
    val warning: String? = null,
    val error: String? = null,
    val hasSearched: Boolean = false,
    val importing: Boolean = false,
    val activeUsername: String = ""
)

class ChessComViewModel(private val container: AppContainer) : ViewModel() {
    private val _state = MutableStateFlow(ChessComUiState())
    val state = _state.asStateFlow()
    private var searchJob: Job? = null
    private var gamesJob: Job? = null

    init {
        viewModelScope.launch {
            container.settings.settings.collect { settings ->
                if (_state.value.username.isBlank() && settings.lastUsername.isNotBlank()) {
                    _state.update { it.copy(username = settings.lastUsername) }
                }
            }
        }
    }

    fun updateUsername(value: String) {
        _state.update { it.copy(username = value, error = null) }
    }

    fun search() {
        val username = ChessComApi.normalizeUsername(_state.value.username)
        val validation = ChessComApi.validateUsername(username)
        if (validation != null) {
            _state.update { it.copy(error = validation) }
            return
        }
        searchJob?.cancel()
        gamesJob?.cancel()
        searchJob = viewModelScope.launch {
            _state.update {
                it.copy(
                    loadingProfile = true, error = null, warning = null, hasSearched = true, activeUsername = username,
                    profile = null, archives = emptyList(), selectedArchive = null, games = emptyList(), selectedIds = emptySet()
                )
            }
            container.settings.setLastUsername(username)
            val profileOutcome = container.chessComRepository.loadProfile(username)
            when (profileOutcome) {
                is LoadOutcome.Fresh -> _state.update { it.copy(profile = profileOutcome.data) }
                is LoadOutcome.Cached -> _state.update { it.copy(profile = profileOutcome.data, warning = profileOutcome.warning) }
                is LoadOutcome.Failure -> {
                    _state.update { it.copy(loadingProfile = false, error = profileOutcome.message) }
                    return@launch
                }
            }
            val archivesOutcome = container.chessComRepository.loadArchives(username)
            when (archivesOutcome) {
                is LoadOutcome.Fresh -> {
                    _state.update { it.copy(archives = archivesOutcome.data, loadingProfile = false) }
                    archivesOutcome.data.firstOrNull()?.let { loadArchive(it) }
                }
                is LoadOutcome.Cached -> {
                    _state.update { it.copy(archives = archivesOutcome.data, warning = archivesOutcome.warning, loadingProfile = false) }
                    archivesOutcome.data.firstOrNull()?.let { loadArchive(it) }
                }
                is LoadOutcome.Failure -> {
                    _state.update { it.copy(loadingProfile = false, error = archivesOutcome.message) }
                }
            }
        }
    }

    fun loadArchive(archive: ChessComArchive) {
        val username = _state.value.activeUsername.ifBlank { ChessComApi.normalizeUsername(_state.value.username) }
        gamesJob?.cancel()
        _state.update { it.copy(selectedArchive = archive, loadingGames = true, games = emptyList(), selectedIds = emptySet(), error = null) }
        gamesJob = viewModelScope.launch {
            val outcome = container.chessComRepository.loadGames(username, archive.year, archive.month)
            when (outcome) {
                is LoadOutcome.Fresh -> _state.update { it.copy(games = outcome.data, loadingGames = false) }
                is LoadOutcome.Cached -> _state.update { it.copy(games = outcome.data, loadingGames = false, warning = outcome.warning) }
                is LoadOutcome.Failure -> _state.update { it.copy(loadingGames = false, error = outcome.message) }
            }
        }
    }

    fun toggleGame(id: String) {
        _state.update { s ->
            val next = if (s.selectedIds.contains(id)) s.selectedIds - id else s.selectedIds + id
            s.copy(selectedIds = next)
        }
    }

    fun selectAllVisible(games: List<GameData>) {
        _state.update { s ->
            val allSelected = games.isNotEmpty() && games.all { it.id in s.selectedIds }
            s.copy(selectedIds = if (allSelected) emptySet() else games.map { it.id }.toSet())
        }
    }

    fun importSelected(onSaved: (GameData) -> Unit) {
        val selected = _state.value.games.filter { it.id in _state.value.selectedIds }
        if (selected.isEmpty()) return
        _state.update { it.copy(importing = true, error = null) }
        viewModelScope.launch {
            try {
                val saved = withContext(Dispatchers.IO) { container.repository.saveGames(selected) }
                _state.update { it.copy(importing = false, selectedIds = emptySet()) }
                saved.firstOrNull()?.let(onSaved)
            } catch (e: Exception) {
                _state.update { it.copy(importing = false, error = e.message ?: "Could not save games") }
            }
        }
    }

    fun dismissError() = _state.update { it.copy(error = null) }
    fun dismissWarning() = _state.update { it.copy(warning = null) }
}

data class PgnUiState(
    val text: String = "",
    val parsed: List<GameData> = emptyList(),
    val errors: List<String> = emptyList(),
    val loading: Boolean = false,
    val message: String? = null
)

class PgnImportViewModel(private val container: AppContainer) : ViewModel() {
    private val _state = MutableStateFlow(PgnUiState())
    val state = _state.asStateFlow()

    fun updateText(value: String) = _state.update { it.copy(text = value, message = null) }

    fun loadSample() {
        _state.update { it.copy(text = SAMPLE_PGN) }
        parse()
    }

    fun parse() {
        val text = _state.value.text
        if (text.isBlank()) {
            _state.update { it.copy(errors = listOf("Paste a PGN or choose Try a sample first."), parsed = emptyList()) }
            return
        }
        _state.update { it.copy(loading = true, errors = emptyList(), parsed = emptyList(), message = null) }
        viewModelScope.launch {
            val result = withContext(Dispatchers.Default) { PgnParser.parse(text, "pgn") }
            _state.update {
                it.copy(
                    loading = false,
                    parsed = result.games,
                    errors = result.errors,
                    message = if (result.games.isNotEmpty()) "${result.games.size} game${if (result.games.size == 1) "" else "s"} ready to import" else null
                )
            }
        }
    }

    fun saveGame(game: GameData, onSaved: (GameData) -> Unit) {
        viewModelScope.launch {
            val fresh = game.copy(id = newId("pgn"))
            val saved = withContext(Dispatchers.IO) { container.repository.saveGame(fresh) }
            onSaved(saved)
        }
    }

    fun saveAll(onSaved: (GameData) -> Unit) {
        val games = _state.value.parsed
        if (games.isEmpty()) return
        viewModelScope.launch {
            val saved = withContext(Dispatchers.IO) {
                container.repository.saveGames(games.mapIndexed { i, g -> g.copy(id = newId("pgn"), createdAt = System.currentTimeMillis() + i) })
            }
            saved.firstOrNull()?.let(onSaved)
            _state.update { it.copy(parsed = emptyList(), message = "Saved ${saved.size} game${if (saved.size == 1) "" else "s"} to your library") }
        }
    }

    companion object {
        val SAMPLE_PGN = """
            [Event "Paris Opera"]
            [Site "Paris FRA"]
            [Date "1858.11.02"]
            [Round "?"]
            [White "Paul Morphy"]
            [Black "Duke Karl / Count Isouard"]
            [Result "1-0"]
            [ECO "C41"]
            [Opening "Philidor Defense"]
            [TimeControl "600"]

            1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
            8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
            14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0
        """.trimIndent()
    }
}

data class FenUiState(
    val inputFen: String = START_FEN,
    val validationError: String? = null,
    val initialFen: String = START_FEN,
    val currentFen: String = START_FEN,
    val exploreMoves: List<String> = emptyList(),
    val eval: WhiteEval? = null,
    val lines: List<EngineLine> = emptyList(),
    val depth: Int = 0,
    val thinking: Boolean = false,
    val terminal: String? = null,
    val selectedSquare: Int? = null,
    val legalTargets: Set<Int> = emptySet(),
    val pendingPromotion: Pair<Int, Int>? = null,
    val saving: Boolean = false
)

class FenStudioViewModel(private val container: AppContainer) : ViewModel() {
    private val _state = MutableStateFlow(FenUiState())
    val state = _state.asStateFlow()
    private var evalJob: Job? = null
    private var stopFlag = AtomicBoolean(false)

    init {
        evaluateCurrent()
    }

    fun setInputFen(raw: String) {
        val fen = raw.trim()
        _state.update { it.copy(inputFen = raw) }
        if (fen.isEmpty()) {
            _state.update { it.copy(validationError = "Enter a FEN position.") }
            return
        }
        val parsed = try { ChessPosition.fromFen(fen) } catch (e: Exception) {
            _state.update { it.copy(validationError = e.message ?: "Invalid FEN") }
            return
        }
        val w = parsed.kingSquare(Color.WHITE)
        val b = parsed.kingSquare(Color.BLACK)
        if (kotlin.math.abs(w % 8 - b % 8) <= 1 && kotlin.math.abs(w / 8 - b / 8) <= 1) {
            _state.update { it.copy(validationError = "Kings cannot be adjacent.") }
            return
        }
        val normalized = parsed.fen()
        _state.update {
            it.copy(
                inputFen = normalized, validationError = null, initialFen = normalized, currentFen = normalized,
                exploreMoves = emptyList(), selectedSquare = null, legalTargets = emptySet(), eval = null, lines = emptyList(), terminal = null
            )
        }
        evaluateCurrent()
    }

    fun evaluateCurrent() {
        val fen = _state.value.currentFen
        val pos = try { ChessPosition.fromFen(fen) } catch (_: Exception) { return }
        evalJob?.cancel()
        stopFlag.set(true)
        val flag = AtomicBoolean(false)
        stopFlag = flag
        _state.update { it.copy(thinking = true, terminal = null) }
        val options = EngineOptions(depth = 4, movetimeMs = 600, multiPv = 3)
        evalJob = viewModelScope.launch {
            var finalResult: com.knightscope.mobile.chess.EngineResult? = null
            withContext(Dispatchers.Default) {
                finalResult = container.engine.analyzePosition(
                    pos,
                    options,
                    onProgress = { progress ->
                        val eval = EvalMath.whiteEvalFromEngine(progress.scoreCp, progress.mateIn, pos.turn)
                        _state.update { it.copy(eval = eval, lines = progress.lines, depth = progress.depth, thinking = true) }
                    },
                    shouldStop = { flag.get() }
                )
            }
            val result = finalResult
            if (result != null && !flag.get()) {
                val eval = EvalMath.whiteEvalFromEngine(result.scoreCp, result.mateIn, pos.turn)
                _state.update {
                    it.copy(eval = eval, lines = result.lines, depth = result.depth, thinking = false, terminal = result.terminal)
                }
            } else {
                _state.update { it.copy(thinking = false) }
            }
        }
    }

    fun onSquareTap(square: Int) {
        val state = _state.value
        val pos = try { ChessPosition.fromFen(state.currentFen) } catch (_: Exception) { return }
        val selected = state.selectedSquare
        if (selected != null && state.legalTargets.contains(square)) {
            attemptMove(selected, square)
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
        val state = _state.value
        val pos = try { ChessPosition.fromFen(state.currentFen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        if (candidates.isEmpty()) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        if (candidates.any { it.promotion != null }) {
            _state.update { it.copy(pendingPromotion = from to to) }
            return
        }
        attemptMove(from, to)
    }

    fun choosePromotion(piece: com.knightscope.mobile.chess.PieceType?) {
        val pending = _state.value.pendingPromotion ?: return
        _state.update { it.copy(pendingPromotion = null) }
        if (piece != null) attemptMove(pending.first, pending.second, piece)
    }

    private fun attemptMove(from: Int, to: Int, promotion: com.knightscope.mobile.chess.PieceType? = null) {
        val state = _state.value
        val pos = try { ChessPosition.fromFen(state.currentFen) } catch (_: Exception) { return }
        val candidates = pos.legalMoves().filter { it.from == from && it.to == to }
        val move = if (promotion != null) candidates.firstOrNull { it.promotion == promotion }
        else candidates.firstOrNull { it.promotion == null } ?: candidates.firstOrNull { it.promotion == com.knightscope.mobile.chess.PieceType.QUEEN }
        if (move == null) {
            _state.update { it.copy(selectedSquare = null, legalTargets = emptySet()) }
            return
        }
        pos.makeMoveUnchecked(move)
        _state.update {
            it.copy(
                currentFen = pos.fen(),
                exploreMoves = it.exploreMoves + move.uci(),
                selectedSquare = null, legalTargets = emptySet(), lines = emptyList(), eval = null
            )
        }
        evaluateCurrent()
    }

    fun undoExplore() {
        val state = _state.value
        if (state.exploreMoves.isEmpty()) return
        val remaining = state.exploreMoves.dropLast(1)
        val pos = try { ChessPosition.fromFen(state.initialFen) } catch (_: Exception) { return }
        for (uci in remaining) pos.applyUci(uci) ?: break
        _state.update {
            it.copy(
                currentFen = pos.fen(), exploreMoves = remaining, selectedSquare = null,
                legalTargets = emptySet(), lines = emptyList(), eval = null
            )
        }
        evaluateCurrent()
    }

    fun reset() {
        val state = _state.value
        _state.update {
            it.copy(
                currentFen = state.initialFen, exploreMoves = emptyList(), selectedSquare = null,
                legalTargets = emptySet(), lines = emptyList(), eval = null, terminal = null
            )
        }
        evaluateCurrent()
    }

    fun loadStartPosition() = setInputFen(START_FEN)

    fun saveCurrentPosition(onSaved: (GameData) -> Unit) {
        val state = _state.value
        _state.update { it.copy(saving = true) }
        viewModelScope.launch {
            val game = GameData(
                id = newId("fen"),
                source = "fen",
                startFen = state.currentFen,
                moves = emptyList(),
                white = "Position",
                black = "To move",
                result = "*",
                whiteRating = null,
                blackRating = null,
                createdAt = System.currentTimeMillis(),
                updatedAt = System.currentTimeMillis()
            )
            val saved = withContext(Dispatchers.IO) { container.repository.saveGame(game) }
            _state.update { it.copy(saving = false) }
            onSaved(saved)
        }
    }

    override fun onCleared() {
        stopFlag.set(true)
        evalJob?.cancel()
        super.onCleared()
    }
}
