package com.knightscope.mobile.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.knightscope.mobile.chess.AnalysisRecord
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.data.repo.AppContainer
import com.knightscope.mobile.data.repo.PracticeProgress
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class HomeViewModel(container: AppContainer) : ViewModel() {
    val games: StateFlow<List<GameData>> = container.repository.observeGames()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val reviewedIds: StateFlow<Set<String>> = container.repository.observeReviewedIds()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())
}

class LibraryViewModel(private val container: AppContainer) : ViewModel() {
    val games: StateFlow<List<GameData>> = container.repository.observeGames()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    val reviewedIds: StateFlow<Set<String>> = container.repository.observeReviewedIds()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    fun deleteGame(id: String) {
        viewModelScope.launch { container.repository.deleteGame(id) }
    }
}
