package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.ui.components.ConfirmDialog
import com.knightscope.mobile.ui.components.EmptyState
import com.knightscope.mobile.ui.components.GameListCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.viewmodel.LibraryViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@Composable
fun LibraryScreen(
    onOpenAnalysis: (String) -> Unit,
    onOpenImport: () -> Unit
) {
    val vm: LibraryViewModel = knightViewModel { LibraryViewModel(it) }
    val games by vm.games.collectAsStateWithLifecycle()
    val reviewed by vm.reviewedIds.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }
    var filter by remember { mutableStateOf("all") }
    var pendingDelete by remember { mutableStateOf<GameData?>(null) }

    val filtered = remember(games, query, filter) {
        games.filter { game ->
            val matchesQuery = query.isBlank() || listOf(game.white, game.black, game.opening, game.eco, game.event, game.sourceUsername)
                .any { it.contains(query.trim(), ignoreCase = true) }
            val matchesFilter = when (filter) {
                "chesscom" -> game.source == "chesscom"
                "imported" -> game.source != "chesscom"
                "reviewed" -> game.id in reviewed
                else -> true
            }
            matchesQuery && matchesFilter
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(
            title = "Library",
            subtitle = "${games.size} game${if (games.size == 1) "" else "s"} · stored on this device"
        )
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp),
            singleLine = true,
            placeholder = { Text("Search players, openings, events…") },
            leadingIcon = { androidx.compose.material3.Icon(Icons.Default.Search, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant) },
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline
            )
        )
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("all" to "All", "chesscom" to "Chess.com", "imported" to "Imported", "reviewed" to "Reviewed").forEach { (key, label) ->
                Pill(text = label, selected = filter == key, onClick = { filter = key })
            }
        }
        Spacer(Modifier.height(4.dp))

        if (games.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = androidx.compose.ui.Alignment.Center) {
                EmptyState(
                    title = "Your library is empty",
                    message = "Import games from Chess.com, paste a PGN or save a FEN position. Everything stays on this device and works offline.",
                    actionLabel = "Import a game",
                    onAction = onOpenImport
                )
            }
        } else if (filtered.isEmpty()) {
            EmptyState(
                title = "No matching games",
                message = "Try a different search or filter.",
                modifier = Modifier.fillMaxSize()
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 30.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(filtered, key = { it.id }) { game ->
                    GameListCard(
                        game = game,
                        reviewed = game.id in reviewed,
                        onClick = { onOpenAnalysis(game.id) },
                        onDelete = { pendingDelete = game }
                    )
                }
            }
        }
    }

    pendingDelete?.let { game ->
        ConfirmDialog(
            title = "Delete this game?",
            message = "This removes ${game.white.ifBlank { "White" }} vs ${game.black.ifBlank { "Black" }}, its review and practice progress from this device.",
            confirmLabel = "Delete",
            onConfirm = { vm.deleteGame(game.id) },
            onDismiss = { pendingDelete = null }
        )
    }
}
