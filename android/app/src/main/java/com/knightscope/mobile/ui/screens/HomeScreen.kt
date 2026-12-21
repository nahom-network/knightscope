package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.ui.components.EvalBar
import com.knightscope.mobile.ui.components.GameListCard
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.HomeViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@Composable
fun HomeScreen(
    onOpenImport: (String) -> Unit,
    onOpenRoute: (String) -> Unit
) {
    val vm: HomeViewModel = knightViewModel { HomeViewModel(it) }
    val games by vm.games.collectAsStateWithLifecycle()
    val reviewed by vm.reviewedIds.collectAsStateWithLifecycle()

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 14.dp, bottom = 30.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.primary),
                    contentAlignment = Alignment.Center
                ) {
                    Text("♞", fontSize = 25.sp, color = MaterialTheme.colorScheme.onPrimary)
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("KnightScope", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground)
                    Text("Private chess coach", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Pill(text = "Offline ready", icon = Icons.Default.Bolt, background = MaterialTheme.colorScheme.primaryContainer, foreground = MaterialTheme.colorScheme.onPrimaryContainer)
                Spacer(Modifier.width(6.dp))
                IconButton(onClick = { onOpenRoute("settings") }) {
                    Icon(Icons.Default.Settings, contentDescription = "Settings", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        item { HomeHeroCard(onAnalyze = { onOpenImport("chesscom") }, onCoach = { onOpenRoute("coach") }) }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    QuickActionCard(
                        modifier = Modifier.weight(1f),
                        title = "Chess.com",
                        subtitle = "Fetch games directly",
                        icon = Icons.Default.CloudDownload,
                        accent = Color(0xFF6FD6FF),
                        onClick = { onOpenImport("chesscom") }
                    )
                    QuickActionCard(
                        modifier = Modifier.weight(1f),
                        title = "Paste PGN",
                        subtitle = "Import & review",
                        icon = Icons.Default.ContentPaste,
                        accent = Color(0xFFC7F36B),
                        onClick = { onOpenImport("pgn") }
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    QuickActionCard(
                        modifier = Modifier.weight(1f),
                        title = "FEN studio",
                        subtitle = "Explore any position",
                        icon = Icons.Default.GridOn,
                        accent = Color(0xFFFFB86B),
                        onClick = { onOpenImport("fen") }
                    )
                    QuickActionCard(
                        modifier = Modifier.weight(1f),
                        title = "Coach arena",
                        subtitle = "Play. Learn. Repeat.",
                        icon = Icons.Default.SportsEsports,
                        accent = Color(0xFFFF8B6B),
                        onClick = { onOpenRoute("coach") }
                    )
                }
            }
        }

        item { PrivacyStrip() }

        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Recent games", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
                Pill(
                    text = if (games.isEmpty()) "Empty" else "${games.size} in library",
                    icon = Icons.Default.KeyboardArrowRight,
                    onClick = { onOpenRoute("library") }
                )
            }
        }

        if (games.isEmpty()) {
            item {
                KCard(onClick = { onOpenImport("chesscom") }) {
                    Column {
                        TagLine("START HERE")
                        Spacer(Modifier.height(6.dp))
                        Text("Bring your first game", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Search a Chess.com username, paste a PGN, or drop in a FEN. Everything is saved locally and stays readable offline.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(12.dp))
                        EvalBar(eval = null)
                    }
                }
            }
        } else {
            items(games.take(3).size, key = { games[it].id }) { index ->
                val game = games[index]
                GameListCard(
                    game = game,
                    reviewed = game.id in reviewed,
                    onClick = { onOpenRoute("analysis/${game.id}?autostart=false") }
                )
            }
        }

        if (games.isNotEmpty()) {
            item {
                KCard(
                    onClick = { onOpenRoute("library") },
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Open full library", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            Text("Search, filter, review and delete saved games", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Icon(Icons.Default.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeHeroCard(onAnalyze: () -> Unit, onCoach: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(28.dp))
            .background(
                Brush.linearGradient(
                    listOf(Color(0xFF264A35), Color(0xFF12281D), Color(0xFF0E1B17))
                )
            )
    ) {
        Text(
            "♞",
            fontSize = 190.sp,
            color = Color(0x14FFFFFF),
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 4.dp, end = 4.dp)
        )
        Column(Modifier.padding(20.dp)) {
            TagLine("BUILT FOR YOUR POCKET", color = Color(0xFFC7F36B))
            Spacer(Modifier.height(8.dp))
            Text(
                "Your chess,\ndecoded.",
                style = MaterialTheme.typography.displaySmall,
                color = Color(0xFFF2F6ED)
            )
            Spacer(Modifier.height(8.dp))
            Text(
                "Move-by-move reviews, mistake practice and a coach that calls out your blunders — powered by an engine that lives on this device.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFC7D6CE)
            )
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                PrimaryButton(text = "Analyze a game", onClick = onAnalyze)
                Pill(
                    text = "Coach arena",
                    icon = Icons.Default.SportsEsports,
                    background = Color(0x22FFFFFF),
                    foreground = Color(0xFFF2F6ED),
                    onClick = onCoach
                )
            }
        }
    }
}

@Composable
private fun QuickActionCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    accent: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    KCard(modifier = modifier, onClick = onClick, contentPadding = 14.dp) {
        Column {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(accent.copy(alpha = 0.18f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = accent, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.height(10.dp))
            Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun PrivacyStrip() {
    KCard(color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f), contentPadding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.Lock, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text("0 servers", style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurface)
                    Text("100% on-device", style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurface)
                }
                Spacer(Modifier.height(2.dp))
                Text(
                    "Game fetching talks straight to api.chess.com from your phone. Nothing else uses the network.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
