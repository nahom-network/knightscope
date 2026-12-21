package com.knightscope.mobile.ui.screens

import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.BotLevel
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.ui.components.ChessBoardView
import com.knightscope.mobile.ui.components.ClassificationBadge
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.PromotionDialog
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.ui.components.SecondaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.MoveSoundEffect
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.theme.BoardPalettes
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.CoachViewModel
import com.knightscope.mobile.viewmodel.knightViewModel
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CoachScreen(
    onBack: () -> Unit,
    onOpenGame: (String) -> Unit
) {
    val vm: CoachViewModel = knightViewModel { CoachViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val settings = rememberAppSettings()
    val palette = BoardPalettes.byId(settings.boardTheme)
    val context = LocalContext.current
    MoveSoundEffect(state.currentFen, settings.soundEnabled)

    var ttsReady by remember { mutableStateOf(false) }
    val tts = remember {
        TextToSpeech(context) { status ->
            Handler(Looper.getMainLooper()).post {
                ttsReady = status == TextToSpeech.SUCCESS
            }
        }
    }
    DisposableEffect(tts) {
        onDispose {
            tts.stop()
            tts.shutdown()
        }
    }
    val feedback = state.feedback
    LaunchedEffect(feedback?.id, settings.coachVoice, ttsReady) {
        if (feedback != null && settings.coachVoice && ttsReady) {
            tts.language = Locale.US
            val spoken = buildString {
                append(feedback.title)
                append(". ")
                append(feedback.message)
            }
            tts.speak(spoken, TextToSpeech.QUEUE_FLUSH, null, "coach-${feedback.id}")
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(
            title = "Coach arena",
            subtitle = "Play the bot. Get graded. Improve.",
            onBack = onBack,
            trailing = {
                Pill(
                    text = if (settings.coachVoice) "Voice on" else "Voice off",
                    background = if (settings.coachVoice) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                    foreground = if (settings.coachVoice) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        )

        if (!state.started) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                KCard(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                    borderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.25f),
                    contentPadding = 18.dp
                ) {
                    Column {
                        TagLine("ON-DEVICE SPARRING")
                        Spacer(Modifier.height(6.dp))
                        Text("Pick your opponent.", style = MaterialTheme.typography.headlineMedium, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Every move you play is graded by the built-in engine. Miss a win or blunder a piece and Coach will tell you — out loud if you want.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                Text("Bot strength", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                BotLevel.entries.forEach { level ->
                    val selected = state.level == level
                    KCard(
                        onClick = { vm.setLevel(level) },
                        borderColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                        color = if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.30f) else MaterialTheme.colorScheme.surface,
                        contentPadding = 14.dp
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier
                                    .size(20.dp)
                                    .clip(CircleShape)
                                    .border(2.dp, if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline, CircleShape),
                                contentAlignment = Alignment.Center
                            ) {
                                if (selected) {
                                    Box(Modifier.size(10.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(level.label, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(level.tagline, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Pill(text = "d${level.depth} · ${level.movetimeMs}ms")
                        }
                    }
                }

                Text("Choose your side", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SideCard(
                        title = "White",
                        glyph = "♔",
                        subtitle = "You move first",
                        selected = state.playerColor == ChessColor.WHITE,
                        onClick = { vm.setPlayerColor(ChessColor.WHITE) },
                        modifier = Modifier.weight(1f)
                    )
                    SideCard(
                        title = "Black",
                        glyph = "♚",
                        subtitle = "Bot moves first",
                        selected = state.playerColor == ChessColor.BLACK,
                        onClick = { vm.setPlayerColor(ChessColor.BLACK) },
                        modifier = Modifier.weight(1f)
                    )
                }

                PrimaryButton(text = "Start game", onClick = vm::startGame, modifier = Modifier.fillMaxWidth())
                Text(
                    "The engine runs entirely on your phone. No account, no server, no data leaves the device.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(16.dp))
            }
            return@Column
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pill(text = state.level.label, selected = true)
                Pill(text = if (state.playerColor == ChessColor.WHITE) "You: White" else "You: Black")
                Spacer(Modifier.weight(1f))
                if (state.thinking) {
                    CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(2.dp))
                }
                Text(state.statusText, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            val lastMove = state.moves.lastOrNull()?.uci?.let { uci ->
                if (uci.length >= 4) {
                    val f = com.knightscope.mobile.chess.squareFromName(uci.substring(0, 2))
                    val t = com.knightscope.mobile.chess.squareFromName(uci.substring(2, 4))
                    if (f != null && t != null) f to t else null
                } else null
            }
            ChessBoardView(
                fen = state.currentFen,
                orientation = state.playerColor,
                selectedSquare = state.selectedSquare,
                legalTargets = state.legalTargets,
                lastMove = lastMove,
                palette = palette,
                interactive = !state.thinking && !state.gameOver,
                onSquareTap = vm::onSquareTap,
                onMoveAttempt = vm::onMoveAttempt,
                modifier = Modifier.fillMaxWidth()
            )

            state.feedback?.let { fb ->
                KCard(
                    color = if (fb.classification != null && MoveClass.isNegative(fb.classification)) MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.35f) else MaterialTheme.colorScheme.surface,
                    contentPadding = 14.dp
                ) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (fb.classification != null) {
                                ClassificationBadge(classification = fb.classification)
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(fb.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(fb.message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (fb.line.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                "Line: ${fb.line.joinToString(" ")}",
                                style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 2
                            )
                        }
                    }
                }
            }

            if (state.gameOver) {
                KCard(contentPadding = 16.dp) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                        Text("♞", fontSize = 36.sp, color = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.height(4.dp))
                        Text(state.resultTitle ?: "Game over", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryButton(text = "Play again", onClick = vm::startGame)
                            SecondaryButton(text = "Change setup", onClick = vm::backToSetup)
                        }
                        if (state.moves.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            if (state.savedGameId != null) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    SecondaryButton(text = "Saved ✓", onClick = {}, enabled = false)
                                    SecondaryButton(text = "Open in analysis", onClick = { vm.state.value.savedGameId?.let(onOpenGame) })
                                }
                            } else {
                                SecondaryButton(
                                    text = if (state.saving) "Saving…" else "Save game to library",
                                    onClick = { vm.saveGameToLibrary() },
                                    enabled = !state.saving
                                )
                            }
                        }
                    }
                }
            } else if (state.moves.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    SecondaryButton(text = "New game", onClick = vm::startGame, modifier = Modifier.weight(1f))
                    SecondaryButton(text = "Change setup", onClick = vm::backToSetup, modifier = Modifier.weight(1f))
                }
            }

            if (state.moves.isNotEmpty()) {
                KCard(contentPadding = 14.dp) {
                    Column {
                        Text("Move history", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(8.dp))
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.moves.forEachIndexed { index, rec ->
                                val showNumber = index == 0 || state.moves[index - 1].moveNumber != rec.moveNumber || state.moves[index - 1].color == "b"
                                val cls = state.moveClasses[rec.ply]
                                val isPlayerMove = rec.colorEnum == state.playerColor
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant)
                                        .padding(horizontal = 8.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (showNumber) {
                                        Text(
                                            "${rec.moveNumber}${if (rec.color == "w") "." else "..."}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Spacer(Modifier.width(3.dp))
                                    }
                                    if (cls != null) {
                                        Text(
                                            MoveClass.meta(cls).short,
                                            style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono, fontWeight = FontWeight.Black),
                                            color = Color(MoveClass.meta(cls).colorHex)
                                        )
                                        Spacer(Modifier.width(3.dp))
                                    } else if (!isPlayerMove) {
                                        Text(
                                            "•",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.secondary
                                        )
                                        Spacer(Modifier.width(3.dp))
                                    }
                                    Text(rec.san, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                                }
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(18.dp))
        }
    }

    if (state.pendingPromotion != null) {
        PromotionDialog(
            color = state.playerColor,
            onDismiss = { vm.choosePromotion(null) },
            onChoose = vm::choosePromotion
        )
    }
}

@Composable
private fun SideCard(
    title: String,
    glyph: String,
    subtitle: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    KCard(
        modifier = modifier,
        onClick = onClick,
        borderColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
        color = if (selected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.30f) else MaterialTheme.colorScheme.surface,
        contentPadding = 14.dp
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
            Text(glyph, fontSize = 34.sp, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.height(4.dp))
            Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        }
    }
}
