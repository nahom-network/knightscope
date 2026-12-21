package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.data.remote.ChessComProfile
import com.knightscope.mobile.ui.components.InlineError
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.ChessComViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@Composable
fun ChessComTab(onOpenGame: (String) -> Unit) {
    val vm: ChessComViewModel = knightViewModel { ChessComViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val keyboard = LocalSoftwareKeyboardController.current
    var resultFilter by remember { mutableStateOf("all") }

    val side = state.profile?.let { p -> state.games.firstOrNull()?.playerSide }
    val filtered = remember(state.games, resultFilter) {
        when (resultFilter) {
            "win" -> state.games.filter { g -> g.playerSide?.let { g.outcomeForColor(it) == "win" } == true }
            "loss" -> state.games.filter { g -> g.playerSide?.let { g.outcomeForColor(it) == "loss" } == true }
            "draw" -> state.games.filter { g -> g.playerSide?.let { g.outcomeForColor(it) == "draw" } == true }
            else -> state.games
        }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 110.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item { DirectChessComNotice() }

            item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = state.username,
                        onValueChange = vm::updateUsername,
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        label = { Text("Chess.com username") },
                        leadingIcon = { Text("@", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { keyboard?.hide(); vm.search() }),
                        shape = RoundedCornerShape(16.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = MaterialTheme.colorScheme.primary,
                            unfocusedBorderColor = MaterialTheme.colorScheme.outline
                        )
                    )
                    IconButton(
                        onClick = { keyboard?.hide(); vm.search() },
                        modifier = Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(MaterialTheme.colorScheme.primary)
                    ) {
                        Icon(Icons.Default.Search, contentDescription = "Search", tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
            }

            item {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf("hikaru", "magnuscarlsen", "gothamchess", "danielnaroditsky").forEach { name ->
                        Pill(text = name, onClick = { vm.updateUsername(name); vm.search() })
                    }
                }
            }

            if (state.loadingProfile) {
                item {
                    KCard {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.5.dp)
                            Spacer(Modifier.width(12.dp))
                            Column {
                                Text("Calling api.chess.com directly", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text("Your phone is fetching the profile and archives.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }

            state.warning?.let { warning ->
                item {
                    KCard(color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.5f), borderColor = Color.Transparent, contentPadding = 12.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Offline mode · showing saved data", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onTertiaryContainer, modifier = Modifier.weight(1f))
                            Pill(text = "Dismiss", onClick = vm::dismissWarning)
                        }
                    }
                }
            }

            state.error?.let { error ->
                item {
                    Column {
                        InlineError(error)
                        if (state.profile == null) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                "No problem — you can still paste a PGN or use FEN Studio fully offline.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }

            state.profile?.let { profile ->
                item { ProfileCard(profile = profile, onRefresh = vm::search) }
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Monthly archives", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                        if (state.archives.isNotEmpty()) Text("${state.archives.size} months", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (state.archives.isNotEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(state.archives, key = { "${it.year}-${it.month}" }) { archive ->
                                val selected = state.selectedArchive?.let { it.year == archive.year && it.month == archive.month } == true
                                Pill(
                                    text = archive.label,
                                    selected = selected,
                                    onClick = { vm.loadArchive(archive) }
                                )
                            }
                        }
                    }
                }
            }

            if (state.loadingGames) {
                item {
                    KCard(contentPadding = 14.dp) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                                Spacer(Modifier.width(10.dp))
                                Text("Fetching ${state.selectedArchive?.label ?: "games"}…", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                            }
                            Spacer(Modifier.height(8.dp))
                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }

            if (state.games.isNotEmpty()) {
                item {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                val selectedCount = state.selectedIds.size
                                Text(
                                    "${filtered.size} game${if (filtered.size == 1) "" else "s"} in ${state.selectedArchive?.label ?: "archive"}",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onSurface
                                )
                                Text(
                                    if (selectedCount > 0) "$selectedCount selected for import" else "Tap games to select them",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Pill(
                                text = if (filtered.isNotEmpty() && filtered.all { it.id in state.selectedIds }) "Clear" else "Select all",
                                onClick = { vm.selectAllVisible(filtered) }
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            listOf("all" to "All", "win" to "Wins", "loss" to "Losses", "draw" to "Draws").forEach { (key, label) ->
                                Pill(text = label, selected = resultFilter == key, onClick = { resultFilter = key })
                            }
                        }
                    }
                }
                items(filtered, key = { it.id }) { game ->
                    ChessComGameRow(
                        game = game,
                        selected = game.id in state.selectedIds,
                        onToggle = { vm.toggleGame(game.id) }
                    )
                }
            } else if (!state.loadingProfile && !state.loadingGames && state.hasSearched && state.profile != null && state.selectedArchive != null && state.error == null) {
                item {
                    KCard(contentPadding = 18.dp) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("No games in this archive", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.height(4.dp))
                            Text("Pick another month above, or try a different username.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }

            if (state.profile == null && !state.loadingProfile && state.error == null) {
                item {
                    KCard(contentPadding = 18.dp) {
                        Column {
                            Text("How direct fetch works", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                "Type any public Chess.com username. The app asks api.chess.com for the profile, monthly archives and games straight from this device over HTTPS. There is no KnightScope server storing or relaying your requests.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(10.dp))
                            Text(
                                "Fetched months are cached on-device so you can still browse them without a connection.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }

        if (state.selectedIds.isNotEmpty()) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                KCard(color = MaterialTheme.colorScheme.surface, contentPadding = 12.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${state.selectedIds.size} selected", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            Text("Saved offline in your library", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        PrimaryButton(
                            text = if (state.importing) "Saving…" else "Import & open",
                            onClick = { vm.importSelected { saved -> onOpenGame(saved.id) } },
                            enabled = !state.importing
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DirectChessComNotice() {
    KCard(color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.35f), borderColor = Color.Transparent, contentPadding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.secondary.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Default.CloudDownload, contentDescription = null, tint = MaterialTheme.colorScheme.secondary, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(10.dp))
            Column {
                Text("Direct to Chess.com", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                Text(
                    "Device → api.chess.com. No KnightScope server or proxy in between.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun ProfileCard(profile: ChessComProfile, onRefresh: () -> Unit) {
    KCard(contentPadding = 16.dp) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        profile.username.take(1).uppercase(),
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (!profile.title.isNullOrBlank()) {
                            Pill(text = profile.title!!, selected = true)
                            Spacer(Modifier.width(6.dp))
                        }
                        Text(profile.username, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    val sub = listOfNotNull(
                        profile.name?.takeIf { it.isNotBlank() },
                        profile.countryCode?.let { code -> flagEmoji(code) + " " + code },
                        profile.location?.takeIf { it.isNotBlank() }
                    ).joinToString(" · ")
                    if (sub.isNotBlank()) Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton(onClick = onRefresh) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (profile.ratings.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf("rapid" to "Rapid", "blitz" to "Blitz", "bullet" to "Bullet", "daily" to "Daily", "tactics" to "Tactics").forEach { (key, label) ->
                        val rating = profile.ratings[key] ?: return@forEach
                        Column(
                            modifier = Modifier
                                .clip(RoundedCornerShape(14.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant)
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                        ) {
                            Text(label.uppercase(), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(rating.toString(), style = MaterialTheme.typography.titleMedium.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurface)
                        }
                    }
                }
            }
            profile.followers?.let { followers ->
                Spacer(Modifier.height(10.dp))
                Text("$followers followers · member since ${profile.joined?.let { formatYear(it) } ?: "—"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun ChessComGameRow(game: GameData, selected: Boolean, onToggle: () -> Unit) {
    val side = game.playerSide ?: ChessColor.WHITE
    val outcome = game.outcomeForColor(side)
    val resultColor = when (outcome) {
        "win" -> Color(0xFF8BE28B)
        "loss" -> Color(0xFFFF8B6B)
        "draw" -> Color(0xFF9FC4D4)
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    val opponent = if (side == ChessColor.WHITE) game.black else game.white
    val ownRating = if (side == ChessColor.WHITE) game.whiteRating else game.blackRating
    val oppRating = if (side == ChessColor.WHITE) game.blackRating else game.whiteRating
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.12f) else MaterialTheme.colorScheme.surface)
            .clickable(onClick = onToggle)
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(
            checked = selected,
            onCheckedChange = { onToggle() },
            colors = CheckboxDefaults.colors(checkedColor = MaterialTheme.colorScheme.primary, uncheckedColor = MaterialTheme.colorScheme.outline)
        )
        Spacer(Modifier.width(4.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    (if (side == ChessColor.WHITE) "White" else "Black") + " vs $opponent",
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    outcome.replaceFirstChar { it.uppercase() },
                    style = MaterialTheme.typography.labelMedium,
                    color = resultColor
                )
            }
            Spacer(Modifier.height(2.dp))
            Text(
                listOfNotNull(
                    game.displayDate().takeIf { it.isNotBlank() },
                    game.timeClass.replaceFirstChar { it.uppercase() }.takeIf { it.isNotBlank() },
                    ownRating?.let { "You $it" },
                    oppRating?.let { "Opp $it" }
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            val opening = game.opening.ifBlank { game.eco }
            if (opening.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(opening, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Spacer(Modifier.width(8.dp))
        Text(game.resultText(), style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

private fun flagEmoji(code: String): String {
    if (code.length != 2 || code.any { !it.isLetter() }) return ""
    return String(Character.toChars(0x1F1E6 + (code[0].uppercaseChar() - 'A'))) +
        String(Character.toChars(0x1F1E6 + (code[1].uppercaseChar() - 'A')))
}

private fun formatYear(millis: Long): String {
    return java.text.SimpleDateFormat("yyyy", java.util.Locale.US).format(java.util.Date(millis))
}
