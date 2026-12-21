package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Flip
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.AnalysisPreset
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.EngineLine
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.MoveAnalysis
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.ui.components.ChessBoardView
import com.knightscope.mobile.ui.components.ClassificationBadge
import com.knightscope.mobile.ui.components.EvalBar
import com.knightscope.mobile.ui.components.EvalPill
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
import com.knightscope.mobile.viewmodel.AnalysisUiState
import com.knightscope.mobile.viewmodel.AnalysisViewModel
import com.knightscope.mobile.viewmodel.knightViewModel
import kotlinx.coroutines.delay

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AnalysisScreen(
    gameId: String,
    autostart: Boolean,
    onBack: () -> Unit,
    onOpenReview: () -> Unit,
    onOpenPractice: () -> Unit
) {
    val vm: AnalysisViewModel = knightViewModel(key = "analysis-$gameId") { AnalysisViewModel(it, gameId) }
    val state by vm.state.collectAsStateWithLifecycle()
    val settings = rememberAppSettings()
    val palette = BoardPalettes.byId(settings.boardTheme)
    var playing by remember { mutableStateOf(false) }

    LaunchedEffect(autostart, state.loading, state.game?.id) { vm.maybeAutostart(autostart) }
    MoveSoundEffect(state.currentFen, settings.soundEnabled && !state.loading && !state.analyzing)
    LaunchedEffect(playing, state.currentPly) {
        if (playing) {
            val last = state.game?.lastPly ?: 0
            if (state.currentPly >= last) {
                playing = false
            } else {
                delay(1100)
                vm.step(1)
            }
        }
    }

    val game = state.game
    if (state.loading) {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }
    if (game == null) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            ScreenHeader(title = "Analysis", onBack = onBack)
            Text(state.error ?: "Game not found.", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(20.dp))
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(
            title = game.playerSummary(),
            subtitle = listOfNotNull(
                game.source.replaceFirstChar { it.uppercase() },
                game.timeClass.replaceFirstChar { it.uppercase() }.takeIf { it.isNotBlank() },
                game.resultText().takeIf { it != "*" }
            ).joinToString(" · "),
            onBack = onBack,
            trailing = {
                IconButton(onClick = vm::flipBoard) {
                    Icon(Icons.Default.Flip, contentDescription = "Flip board", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (state.analyzing) {
                KCard(contentPadding = 14.dp) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Local review", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                            Text("${(state.analysisProgress * 100).toInt().coerceIn(0, 100)}%", style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.primary)
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(state.analysisStage, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(8.dp))
                        LinearProgressIndicator(
                            progress = { state.analysisProgress.toFloat().coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth(),
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Running entirely on this device", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                            Pill(text = "Stop", onClick = vm::cancelAnalysis)
                        }
                    }
                }
            }

            ChessBoardView(
                fen = state.currentFen,
                orientation = state.orientation,
                selectedSquare = state.selectedSquare,
                legalTargets = state.legalTargets,
                lastMove = state.lastMove,
                palette = palette,
                interactive = true,
                onSquareTap = vm::onSquareTap,
                onMoveAttempt = vm::onMoveAttempt,
                modifier = Modifier.fillMaxWidth()
            )

            if (state.exploreMoves.isNotEmpty()) {
                KCard(color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.35f), borderColor = Color.Transparent, contentPadding = 10.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Variation", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                            Text("Exploring from move ${state.currentPly} · ${state.exploreMoves.size} move${if (state.exploreMoves.size == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Pill(text = "Undo", onClick = vm::undoExplore)
                        Spacer(Modifier.width(6.dp))
                        Pill(text = "Return", selected = true, onClick = vm::returnToGame)
                    }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                EvalPill(eval = state.liveEval, depth = state.liveDepth, thinking = state.liveThinking)
                EvalBar(eval = state.liveEval, modifier = Modifier.weight(1f))
                if (state.liveTerminal != null) {
                    Pill(text = terminalLabel(state.liveTerminal))
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                IconButton(onClick = { vm.goToPly(0) }) {
                    Icon(Icons.Default.SkipPrevious, contentDescription = "Start", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton(onClick = { vm.step(-1) }) {
                    Icon(Icons.Default.KeyboardArrowLeft, contentDescription = "Previous move", tint = MaterialTheme.colorScheme.onSurface)
                }
                Text(
                    if (state.currentPly == 0) "Start position" else "Move ${state.currentPly} / ${game.lastPly}",
                    style = MaterialTheme.typography.labelLarge.copy(fontFamily = KnightFonts.mono),
                    color = MaterialTheme.colorScheme.onSurface
                )
                IconButton(onClick = {
                    if (state.exploreMoves.isNotEmpty()) vm.returnToGame()
                    if (state.currentPly >= game.lastPly) vm.goToPly(0)
                    playing = !playing
                }) {
                    Icon(
                        if (playing) Icons.Default.Pause else Icons.Default.PlayArrow,
                        contentDescription = if (playing) "Pause" else "Play",
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
                IconButton(onClick = { vm.step(1) }) {
                    Icon(Icons.Default.KeyboardArrowRight, contentDescription = "Next move", tint = MaterialTheme.colorScheme.onSurface)
                }
                IconButton(onClick = { vm.goToPly(game.lastPly) }) {
                    Icon(Icons.Default.SkipNext, contentDescription = "End", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            // Current move feedback
            if (state.exploreMoves.isEmpty() && state.currentPly > 0) {
                val move = game.moves.getOrNull(state.currentPly - 1)
                val analysis = state.record?.moveAtPly(state.currentPly - 1)
                if (move != null) {
                    if (analysis != null) {
                        MoveInsightCard(move = analysis)
                    } else {
                        KCard(contentPadding = 12.dp) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    "${move.moveNumber}${if (move.color == "w") "." else "..."} ${move.san}",
                                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = KnightFonts.mono),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.weight(1f)
                                )
                                Text("Not reviewed yet", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }

            EngineLinesCard(
                lines = state.liveLines,
                fen = state.currentFen,
                thinking = state.liveThinking,
                depth = state.liveDepth
            )

            // Move list
            if (game.moves.isNotEmpty()) {
                KCard(contentPadding = 14.dp) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Moves", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                            Pill(text = "Start", selected = state.currentPly == 0 && state.exploreMoves.isEmpty(), onClick = { vm.goToPly(0) })
                        }
                        Spacer(Modifier.height(10.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            game.moves.forEachIndexed { index, rec ->
                                val ply = index + 1
                                val selected = state.currentPly == ply && state.exploreMoves.isEmpty()
                                val cls = state.record?.moves?.firstOrNull { it.ply == index }?.classification
                                val moveClassColor = cls?.let { Color(MoveClass.meta(it).colorHex) } ?: MaterialTheme.colorScheme.onSurfaceVariant
                                val bg = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
                                val fg = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                                val showNumber = index == 0 || game.moves[index - 1].moveNumber != rec.moveNumber || game.moves[index - 1].color == "b"
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(bg)
                                        .clickable { vm.goToPly(ply) }
                                        .padding(horizontal = 8.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (showNumber) {
                                        Text(
                                            "${rec.moveNumber}${if (rec.color == "w") "." else "..."}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (selected) fg.copy(alpha = 0.75f) else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                        Spacer(Modifier.width(3.dp))
                                    }
                                    if (cls != null) {
                                        val meta = MoveClass.meta(cls)
                                        Text(
                                            meta.short,
                                            style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono, fontWeight = FontWeight.Black),
                                            color = if (selected) fg else moveClassColor
                                        )
                                        Spacer(Modifier.width(3.dp))
                                    }
                                    Text(rec.san, style = MaterialTheme.typography.labelMedium, color = fg)
                                }
                            }
                        }
                    }
                }
            }

            // Review / analysis actions
            if (game.moves.isNotEmpty()) {
                val complete = state.record?.isComplete == true
                val mistakeCount = state.record?.moves?.count { MoveClass.isMistakeForPractice(it.classification) } ?: 0
                if (complete) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PrimaryButton(
                            text = "Full review",
                            onClick = onOpenReview,
                            modifier = Modifier.weight(1f),
                            icon = null
                        )
                        SecondaryButton(
                            text = "Practice ($mistakeCount)",
                            onClick = onOpenPractice,
                            enabled = mistakeCount > 0,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "Reviewed with ${AnalysisPreset.fromKey(state.record?.preset).label} preset · on-device",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f)
                        )
                        TextButton(onClick = { vm.startAnalysis() }) {
                            Text("Analyze again", style = MaterialTheme.typography.labelSmall)
                        }
                    }
                } else if (!state.analyzing) {
                    if (state.record != null) {
                        Text(
                            "Partial review found — resuming continues from the saved checkpoint.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    PrimaryButton(
                        text = if (state.record != null) "Resume review · ${state.preferredPreset.label}" else "Analyze this game · ${state.preferredPreset.label}",
                        onClick = vm::startAnalysis,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            } else {
                KCard(contentPadding = 14.dp) {
                    Column {
                        TagLine("FEN POSITION")
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Tap a piece and make a move on the board to explore variations. Every line is evaluated live by the engine on this device.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
            Spacer(Modifier.height(18.dp))
        }
    }

    if (state.pendingPromotion != null) {
        val turn = if (state.currentFen.split(" ").getOrNull(1) == "b") ChessColor.BLACK else ChessColor.WHITE
        PromotionDialog(
            color = turn,
            onDismiss = { vm.choosePromotion(null) },
            onChoose = vm::choosePromotion
        )
    }
}

@Composable
fun MoveInsightCard(move: MoveAnalysis, modifier: Modifier = Modifier) {
    val meta = move.classMeta
    KCard(modifier = modifier, contentPadding = 14.dp) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ClassificationBadge(classification = move.classification)
                Spacer(Modifier.width(8.dp))
                Text(
                    "${move.moveNumber}${if (move.color == "w") "." else "..."} ${move.san}",
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = KnightFonts.mono),
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f)
                )
                Text(
                    EvalMath.formatEval(move.evalAfter),
                    style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono),
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
            Spacer(Modifier.height(8.dp))
            Text(move.explanation, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (!move.bestMoveSan.isNullOrBlank() && !move.bestMoveSan.equals(move.san, ignoreCase = true) && MoveClass.isNegative(move.classification)) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Pill(text = "Best: ${move.bestMoveSan}", selected = true)
                    if (move.bestLineSan.isNotEmpty()) {
                        Spacer(Modifier.width(8.dp))
                        Text(
                            move.bestLineSan.take(5).joinToString(" "),
                            style = MaterialTheme.typography.bodySmall.copy(fontFamily = KnightFonts.mono),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
            if (move.isCritical) {
                Spacer(Modifier.height(6.dp))
                TagLine("CRITICAL MOMENT", color = Color(meta.colorHex))
            }
        }
    }
}

@Composable
fun EngineLinesCard(lines: List<EngineLine>, fen: String, thinking: Boolean, depth: Int, modifier: Modifier = Modifier) {
    val turn = if (fen.split(" ").getOrNull(1) == "b") ChessColor.BLACK else ChessColor.WHITE
    KCard(modifier = modifier, contentPadding = 14.dp) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Engine lines", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                if (thinking) {
                    CircularProgressIndicator(modifier = Modifier.size(13.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(5.dp))
                }
                Text(
                    if (depth > 0) "depth $depth · on-device" else "on-device",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(Modifier.height(8.dp))
            if (lines.isEmpty()) {
                Text(
                    if (thinking) "Searching locally…" else "No engine lines for this position.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                lines.filter { it.pv.isNotEmpty() }.take(3).forEachIndexed { index, line ->
                    val eval = EvalMath.whiteEvalFromEngine(line.scoreCp, line.mateIn, turn)
                    Row(modifier = Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.Top) {
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(RoundedCornerShape(7.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("${index + 1}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    EvalMath.formatEval(eval),
                                    style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono),
                                    color = if (eval.whiteCp() >= 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.tertiary
                                )
                                if (line.pvSan.firstOrNull() != null) {
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        line.pvSan.first(),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                            Text(
                                line.pvSan.joinToString(" ").ifBlank { line.pv.joinToString(" ") },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
    }
}

fun terminalLabel(terminal: String?): String = when (terminal) {
    "checkmate" -> "Checkmate"
    "stalemate" -> "Stalemate"
    "draw" -> "Draw"
    else -> terminal ?: ""
}
