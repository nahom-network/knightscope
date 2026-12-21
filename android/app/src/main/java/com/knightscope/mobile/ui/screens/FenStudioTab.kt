package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Flip
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.chess.START_FEN
import com.knightscope.mobile.ui.MoveSoundEffect
import com.knightscope.mobile.ui.components.ChessBoardView
import com.knightscope.mobile.ui.components.EvalBar
import com.knightscope.mobile.ui.components.EvalPill
import com.knightscope.mobile.ui.components.InlineError
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.PromotionDialog
import com.knightscope.mobile.ui.components.SecondaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.theme.BoardPalettes
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.FenStudioViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

private const val SCHOLARS_MATE_FEN = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4"
private const val ENDGAME_FEN = "8/8/8/4k3/8/8/4P3/4K3 w - - 0 1"

@Composable
fun FenStudioTab(onOpenGame: (String) -> Unit) {
    val vm: FenStudioViewModel = knightViewModel { FenStudioViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val settings = rememberAppSettings()
    val palette = BoardPalettes.byId(settings.boardTheme)
    val clipboard = LocalClipboardManager.current
    var whiteAtBottom by rememberSaveable { mutableStateOf(true) }
    var copied by remember { mutableStateOf(false) }
    val orientation = if (whiteAtBottom) ChessColor.WHITE else ChessColor.BLACK
    val turn = if (state.currentFen.split(" ").getOrNull(1) == "b") ChessColor.BLACK else ChessColor.WHITE
    MoveSoundEffect(state.currentFen, settings.soundEnabled)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        OutlinedTextField(
            value = state.inputFen,
            onValueChange = vm::setInputFen,
            modifier = Modifier.fillMaxWidth(),
            label = { Text("FEN position") },
            textStyle = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
            minLines = 2,
            maxLines = 4,
            shape = RoundedCornerShape(16.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline
            )
        )
        state.validationError?.let { InlineError(it) }
        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Pill(text = "Start", onClick = vm::loadStartPosition)
            Pill(text = "Mate threat", onClick = { vm.setInputFen(SCHOLARS_MATE_FEN) })
            Pill(text = "Endgame", onClick = { vm.setInputFen(ENDGAME_FEN) })
            Pill(
                text = if (copied) "Copied ✓" else "Copy FEN",
                onClick = {
                    clipboard.setText(AnnotatedString(state.currentFen))
                    copied = true
                }
            )
            Pill(
                text = "Paste",
                onClick = { clipboard.getText()?.text?.let { vm.setInputFen(it) } }
            )
        }
        Box {
            ChessBoardView(
                fen = state.currentFen,
                orientation = orientation,
                selectedSquare = state.selectedSquare,
                legalTargets = state.legalTargets,
                palette = palette,
                interactive = true,
                onSquareTap = vm::onSquareTap,
                onMoveAttempt = vm::onMoveAttempt,
                modifier = Modifier.fillMaxWidth()
            )
            IconButton(
                onClick = { whiteAtBottom = !whiteAtBottom },
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(36.dp)
                    .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.85f), RoundedCornerShape(10.dp))
            ) {
                Icon(Icons.Default.Flip, contentDescription = "Flip board", tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(18.dp))
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            EvalPill(eval = state.eval, depth = state.depth, thinking = state.thinking)
            EvalBar(eval = state.eval, modifier = Modifier.weight(1f))
        }
        if (state.terminal != null) {
            KCard(contentPadding = 12.dp) {
                Text(
                    when (state.terminal) {
                        "checkmate" -> "Checkmate — the side to move has no legal reply."
                        "stalemate" -> "Stalemate — the game is drawn."
                        "draw" -> "Drawn position."
                        else -> state.terminal ?: ""
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
        if (state.exploreMoves.isNotEmpty()) {
            KCard(color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f), contentPadding = 12.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Exploring a line", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                        Text("${state.exploreMoves.size} move${if (state.exploreMoves.size == 1) "" else "s"} from the FEN · ${state.exploreMoves.joinToString(" ")}", style = MaterialTheme.typography.bodySmall.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                    }
                    Pill(text = "Undo", onClick = vm::undoExplore)
                    Spacer(Modifier.width(6.dp))
                    Pill(text = "Reset", onClick = vm::reset)
                }
            }
        }
        KCard(contentPadding = 14.dp) {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Engine lines", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                    if (state.thinking) {
                        CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(6.dp))
                    }
                    Text(
                        when {
                            state.thinking && state.lines.isEmpty() -> "thinking…"
                            state.depth > 0 -> "depth ${state.depth} · on-device"
                            else -> "on-device"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Spacer(Modifier.height(8.dp))
                if (state.lines.isEmpty()) {
                    Text(
                        if (state.thinking) "Searching locally…" else "No legal moves to analyze.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else {
                    state.lines.take(3).forEachIndexed { index, line ->
                        val lineEval = EvalMath.whiteEvalFromEngine(line.scoreCp, line.mateIn, turn)
                        Row(
                            modifier = Modifier.padding(vertical = 5.dp),
                            verticalAlignment = Alignment.Top
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(22.dp)
                                    .background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(7.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text("${index + 1}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Spacer(Modifier.width(8.dp))
                            Column(Modifier.weight(1f)) {
                                Text(
                                    EvalMath.formatEval(lineEval),
                                    style = MaterialTheme.typography.labelMedium.copy(fontFamily = KnightFonts.mono),
                                    color = if (lineEval.whiteCp() >= 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.tertiary
                                )
                                Text(
                                    line.pvSan.joinToString(" ").ifBlank { line.pv.joinToString(" ") },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 3
                                )
                            }
                        }
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            PrimaryButton(
                text = if (state.saving) "Saving…" else "Save position",
                onClick = { vm.saveCurrentPosition { saved -> onOpenGame(saved.id) } },
                enabled = !state.saving,
                modifier = Modifier.weight(1f)
            )
            SecondaryButton(text = "New", onClick = vm::loadStartPosition)
        }
        Spacer(Modifier.height(18.dp))
    }

    state.pendingPromotion?.let { pending ->
        val pos = remember(state.currentFen) { runCatching { com.knightscope.mobile.chess.ChessPosition.fromFen(state.currentFen) }.getOrNull() }
        PromotionDialog(
            color = pos?.turn ?: turn,
            onDismiss = { vm.choosePromotion(null) },
            onChoose = vm::choosePromotion
        )
    }
}
