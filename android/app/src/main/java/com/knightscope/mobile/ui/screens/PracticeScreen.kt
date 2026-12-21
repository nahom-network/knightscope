package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.ui.MoveSoundEffect
import com.knightscope.mobile.ui.components.ChessBoardView
import com.knightscope.mobile.ui.components.ClassificationBadge
import com.knightscope.mobile.ui.components.EmptyState
import com.knightscope.mobile.ui.components.InlineError
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.PromotionDialog
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.ui.components.SecondaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.theme.BoardPalettes
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.PracticeViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@Composable
fun PracticeScreen(
    gameId: String,
    onBack: () -> Unit
) {
    val vm: PracticeViewModel = knightViewModel(key = "practice-$gameId") { PracticeViewModel(it, gameId) }
    val state by vm.state.collectAsStateWithLifecycle()
    val settings = rememberAppSettings()
    val palette = BoardPalettes.byId(settings.boardTheme)
    val record = state.record
    val game = state.game
    MoveSoundEffect(state.fen, settings.soundEnabled && !state.loading)

    if (state.loading) {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    if (state.error != null && (game == null || record == null || !record.isComplete)) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            ScreenHeader(title = "Practice mistakes", onBack = onBack)
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                InlineError(state.error ?: "Could not load practice.")
                SecondaryButton(text = "Back", onClick = onBack)
            }
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(
            title = "Practice mistakes",
            subtitle = game?.playerSummary() ?: "Find the better move",
            onBack = onBack
        )

        if (record != null) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                val whiteMistakes = record.mistakesFor(ChessColor.WHITE).size
                val blackMistakes = record.mistakesFor(ChessColor.BLACK).size
                Pill(text = "White · $whiteMistakes", selected = state.color == ChessColor.WHITE, onClick = { vm.switchColor(ChessColor.WHITE) })
                Pill(text = "Black · $blackMistakes", selected = state.color == ChessColor.BLACK, onClick = { vm.switchColor(ChessColor.BLACK) })
            }
        }

        if (state.mistakes.isEmpty()) {
            EmptyState(
                title = "Nothing to practice here",
                message = "This side didn't have any inaccuracies, mistakes or blunders flagged. Switch sides above or head back to the review.",
                actionLabel = "Back to review",
                onAction = onBack,
                modifier = Modifier.fillMaxSize()
            )
            return@Column
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (state.finishedAll) {
                KCard(contentPadding = 20.dp) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                        Text("♞", style = MaterialTheme.typography.displayMedium, color = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.height(6.dp))
                        Text("Session complete", style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(6.dp))
                        val total = state.mistakes.size
                        val solved = state.mistakes.count { it.ply in state.progress.solvedPlies }
                        val firstTry = state.mistakes.count { it.ply in state.progress.firstTryPlies }
                        Text(
                            "$solved of $total positions solved · $firstTry first try",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(16.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryButton(text = "Practice again", onClick = vm::restart)
                            SecondaryButton(text = "Back", onClick = onBack)
                        }
                    }
                }
                Spacer(Modifier.height(18.dp))
                return@Column
            }

            val mistake = state.mistakes[state.index]
            val total = state.mistakes.size
            val solvedCount = state.mistakes.count { it.ply in state.progress.solvedPlies }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Pill(text = "Position ${state.index + 1} / $total", selected = true)
                Spacer(Modifier.width(8.dp))
                Text(
                    "$solvedCount solved",
                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            LinearProgressIndicator(
                progress = { if (total == 0) 0f else solvedCount.toFloat() / total },
                modifier = Modifier.fillMaxWidth(),
                color = MaterialTheme.colorScheme.primary
            )

            KCard(contentPadding = 14.dp) {
                Column {
                    TagLine("FIND THE BETTER MOVE", color = Color(mistake.classMeta.colorHex))
                    Spacer(Modifier.height(5.dp))
                    Text(
                        "In the game, ${state.color.label.lowercase()} played ${mistake.san} (move ${mistake.moveNumber}).",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Spacer(Modifier.height(3.dp))
                    Text(
                        "It was graded ${mistake.classMeta.label}. ${if (mistake.bestMoveSan != null) "There was something better — find it on the board." else "Find the best move in this position."}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            ChessBoardView(
                fen = state.fen,
                orientation = state.orientation,
                selectedSquare = state.selectedSquare,
                legalTargets = state.legalTargets,
                palette = palette,
                interactive = !state.evaluating && !state.solvedCurrent && !state.showSolution,
                onSquareTap = vm::onSquareTap,
                onMoveAttempt = vm::onMoveAttempt,
                modifier = Modifier.fillMaxWidth()
            )

            if (state.evaluating) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Checking your move on-device…", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            state.feedback?.let { feedback ->
                KCard(
                    color = if (state.solvedCurrent || state.showSolution) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f) else MaterialTheme.colorScheme.surface,
                    contentPadding = 14.dp
                ) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (feedback.classification != null) {
                                ClassificationBadge(classification = feedback.classification)
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(feedback.title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(feedback.message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        if (feedback.line.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                feedback.line.joinToString(" "),
                                style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        if (state.solvedCurrent || state.showSolution) {
                            PrimaryButton(
                                text = if (state.index + 1 >= total) "Finish session" else "Next mistake",
                                onClick = vm::next,
                                modifier = Modifier.fillMaxWidth()
                            )
                        } else {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PrimaryButton(
                                    text = "Try again",
                                    onClick = vm::clearFeedback,
                                    modifier = Modifier.weight(1f)
                                )
                                SecondaryButton(text = "Show solution", onClick = vm::showSolution, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            if (state.feedback == null && !state.evaluating) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Tap a piece, then a square.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                    Pill(text = "Show solution", onClick = vm::showSolution)
                }
            }
            if (state.feedback != null && !state.solvedCurrent && !state.showSolution && !state.evaluating) {
                // Feedback is shown for a wrong try; board remains interactive for another attempt.
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                SecondaryButton(text = "Previous", onClick = vm::previous, enabled = state.index > 0, modifier = Modifier.weight(1f))
                SecondaryButton(text = "Skip", onClick = vm::next, modifier = Modifier.weight(1f))
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (state.pendingPromotion != null) {
        PromotionDialog(
            color = state.color,
            onDismiss = { vm.choosePromotion(null) },
            onChoose = vm::choosePromotion
        )
    }
}
