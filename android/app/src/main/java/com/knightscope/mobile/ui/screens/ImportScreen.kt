package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.ui.components.SegmentedTabs

@Composable
fun ImportScreen(
    initialTab: String,
    onOpenGame: (String, Boolean) -> Unit
) {
    val settings = rememberAppSettings()
    var tab by rememberSaveable(initialTab) {
        mutableStateOf(if (initialTab in setOf("chesscom", "pgn", "fen")) initialTab else "chesscom")
    }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(title = "Import & analyze", subtitle = "Bring a game in — no account, no middleman")
        SegmentedTabs(
            tabs = listOf("chesscom" to "Chess.com", "pgn" to "PGN", "fen" to "FEN"),
            selected = tab,
            onSelect = { tab = it },
            modifier = Modifier.padding(horizontal = 16.dp)
        )
        Spacer(Modifier.height(10.dp))
        when (tab) {
            "pgn" -> PgnTab { id -> onOpenGame(id, settings.autoAnalyzeOnImport) }
            "fen" -> FenStudioTab { id -> onOpenGame(id, false) }
            else -> ChessComTab { id -> onOpenGame(id, settings.autoAnalyzeOnImport) }
        }
    }
}
