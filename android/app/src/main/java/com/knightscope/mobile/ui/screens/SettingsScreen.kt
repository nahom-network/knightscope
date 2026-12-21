package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.BuildConfig
import com.knightscope.mobile.KnightScopeApp
import com.knightscope.mobile.chess.AnalysisPreset
import com.knightscope.mobile.ui.components.ConfirmDialog
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.ui.components.SegmentedTabs
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.theme.BoardPalettes
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen() {
    val context = LocalContext.current
    val container = remember(context) { (context.applicationContext as KnightScopeApp).container }
    val settings = rememberAppSettings()
    val scope = rememberCoroutineScope()
    val games by container.repository.observeGames().collectAsStateWithLifecycle(initialValue = emptyList())
    var message by remember { mutableStateOf<String?>(null) }
    var confirmErase by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(title = "Settings", subtitle = "Local-first by design")
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            message?.let { msg ->
                KCard(color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f), borderColor = Color.Transparent, contentPadding = 12.dp) {
                    Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }

            // Appearance
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("APPEARANCE")
                    Spacer(Modifier.height(8.dp))
                    Text("Theme", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(8.dp))
                    SegmentedTabs(
                        tabs = listOf("dark" to "Dark", "light" to "Light", "system" to "System"),
                        selected = settings.theme,
                        onSelect = { value -> scope.launch { container.settings.setTheme(value) } }
                    )
                    Spacer(Modifier.height(16.dp))
                    Text("Board palette", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        BoardPalettes.all.forEach { palette ->
                            val selected = settings.boardTheme == palette.id
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .border(
                                        width = if (selected) 2.dp else 1.dp,
                                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                                        shape = RoundedCornerShape(14.dp)
                                    )
                                    .clickable { scope.launch { container.settings.setBoardTheme(palette.id) } }
                                    .padding(6.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Row(Modifier.fillMaxWidth().height(34.dp).clip(RoundedCornerShape(9.dp))) {
                                    Box(Modifier.weight(1f).height(34.dp).background(palette.light))
                                    Box(Modifier.weight(1f).height(34.dp).background(palette.dark))
                                    Box(Modifier.weight(1f).height(34.dp).background(palette.accent))
                                }
                                Spacer(Modifier.height(5.dp))
                                Text(palette.label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
                            }
                        }
                    }
                }
            }

            // Engine
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("ENGINE & REVIEWS")
                    Spacer(Modifier.height(8.dp))
                    Text("Review preset", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(8.dp))
                    AnalysisPreset.entries.forEach { preset ->
                        val selected = settings.analysisPreset == preset
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f) else Color.Transparent)
                                .clickable { scope.launch { container.settings.setPreset(preset) } }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(18.dp)
                                    .clip(CircleShape)
                                    .border(2.dp, if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                if (selected) Box(Modifier.size(9.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
                            }
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text(preset.label, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
                                Text(preset.tagline, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Pill(text = "d${preset.depth} · ${preset.movetimeMs}ms")
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "KnightScope Kotlin Engine is an alpha-beta search engine that runs entirely on your phone. It is a genuine local engine — not Stockfish and not a cloud service. Lower presets finish faster.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Play & coach
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("PLAY & COACH")
                    Spacer(Modifier.height(4.dp))
                    SettingSwitchRow(
                        title = "Move sounds",
                        subtitle = "Play a sound when moves are made",
                        checked = settings.soundEnabled,
                        onCheckedChange = { value -> scope.launch { container.settings.setSoundEnabled(value) } }
                    )
                    SettingSwitchRow(
                        title = "Coach voice",
                        subtitle = "Read aloud Coach feedback during arena games",
                        checked = settings.coachVoice,
                        onCheckedChange = { value -> scope.launch { container.settings.setCoachVoice(value) } }
                    )
                    SettingSwitchRow(
                        title = "Auto-start review after import",
                        subtitle = "Begin the on-device review as soon as a game is imported",
                        checked = settings.autoAnalyzeOnImport,
                        onCheckedChange = { value -> scope.launch { container.settings.setAutoAnalyze(value) } }
                    )
                }
            }

            // Offline data
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("OFFLINE DATA")
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Games, reviews, practice progress and cached Chess.com months live in a local database on this device. No account, no uploads, no analytics.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Pill(
                            text = "Clear Chess.com cache",
                            onClick = {
                                scope.launch {
                                    container.chessComRepository.clearCache()
                                    message = "Cached Chess.com profiles, archives and fetched months cleared."
                                }
                            }
                        )
                        Pill(
                            text = "Test local engine",
                            onClick = {
                                scope.launch {
                                    val result = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                                        container.engine.analyze("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", com.knightscope.mobile.chess.EngineOptions(depth = 2, movetimeMs = 150))
                                    }
                                    message = if (result.bestMoveUci != null) "Engine check ok — found ${result.bestMoveUci} at depth ${result.depth}." else "Engine returned no move."
                                }
                            }
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Saved games: ${games.size}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Pill(
                        text = "Erase library & analyses",
                        background = MaterialTheme.colorScheme.errorContainer,
                        foreground = MaterialTheme.colorScheme.onErrorContainer,
                        onClick = { confirmErase = true }
                    )
                }
            }

            // About
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("ABOUT")
                    Spacer(Modifier.height(6.dp))
                    Text("KnightScope for Android ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Direct Chess.com fetching: profile, archives and monthly games are requested from api.chess.com on this device over HTTPS. There is no KnightScope server, proxy or account in between. Fetched data is cached locally and remains browsable offline.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Offline capability: PGN import, FEN studio, board exploration, game reviews, mistake practice and the Coach arena all work with no connection. Only fetching new Chess.com data needs the network.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "No accounts. No uploads. No analytics. Your games never leave the phone.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    if (confirmErase) {
        ConfirmDialog(
            title = "Erase everything locally?",
            message = "This deletes all ${games.size} saved games, every review, all practice progress and cached Chess.com data from this device. Your Chess.com account is not touched.",
            confirmLabel = "Erase everything",
            onConfirm = {
                scope.launch {
                    container.repository.clearAll()
                    message = "All local games, reviews, practice progress and cached Chess.com data erased."
                }
            },
            onDismiss = { confirmErase = false }
        )
    }
}

@Composable
private fun SettingSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurface)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = MaterialTheme.colorScheme.onPrimary,
                checkedTrackColor = MaterialTheme.colorScheme.primary
            )
        )
    }
}
