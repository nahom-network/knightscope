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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Flip
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SkipPrevious
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.MoveAnalysis
import com.knightscope.mobile.chess.MoveClass
import com.knightscope.mobile.chess.MoveClassifier
import com.knightscope.mobile.ui.components.ChessBoardView
import com.knightscope.mobile.ui.components.ClassificationBadge
import com.knightscope.mobile.ui.components.EvalBar
import com.knightscope.mobile.ui.components.EvalGraph
import com.knightscope.mobile.ui.components.EvalPill
import com.knightscope.mobile.ui.components.InlineError
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.ScreenHeader
import com.knightscope.mobile.ui.components.SecondaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.ui.rememberAppSettings
import com.knightscope.mobile.ui.shareText
import com.knightscope.mobile.ui.theme.BoardPalettes
import com.knightscope.mobile.ui.theme.KnightFonts
import com.knightscope.mobile.viewmodel.ReviewViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReviewScreen(
    gameId: String,
    onBack: () -> Unit,
    onOpenPractice: () -> Unit
) {
    val vm: ReviewViewModel = knightViewModel(key = "review-$gameId") { ReviewViewModel(it, gameId) }
    val state by vm.state.collectAsStateWithLifecycle()
    val settings = rememberAppSettings()
    val palette = BoardPalettes.byId(settings.boardTheme)
    val context = LocalContext.current
    val game = state.game
    val record = state.record

    LaunchedEffect(state.loading, record?.status) {
        if (!state.loading && game != null && record?.isComplete != true && !state.analyzing) {
            vm.startAnalysis(auto = true)
        }
    }

    if (state.loading) {
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    if (game == null) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            ScreenHeader(title = "Game review", onBack = onBack)
            Text(state.error ?: "Game not found.", modifier = Modifier.padding(20.dp))
        }
        return
    }
    if (record?.isComplete != true) {
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            ScreenHeader(title = "Game review", subtitle = game.playerSummary(), onBack = onBack)
            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (state.error != null && !state.analyzing) InlineError(state.error!!)
                KCard {
                    Column {
                        TagLine("LOCAL REVIEW")
                        Spacer(Modifier.height(6.dp))
                        Text(
                            if (state.analyzing) state.stage.ifBlank { "Preparing review…" } else "This game hasn't been reviewed yet.",
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Spacer(Modifier.height(10.dp))
                        LinearProgressIndicator(
                            progress = { if (state.analyzing) state.progress.toFloat().coerceIn(0f, 1f) else 0f },
                            modifier = Modifier.fillMaxWidth(),
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(Modifier.height(10.dp))
                        Text(
                            "The built-in engine evaluates every position on your phone. Progress is checkpointed as it goes.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(12.dp))
                        if (state.analyzing) {
                            SecondaryButton(text = "Stop", onClick = vm::cancelAnalysis)
                        } else {
                            PrimaryButton(text = "Start review", onClick = { vm.startAnalysis() })
                        }
                    }
                }
            }
        }
        return
    }

    val positions = remember(record) { record.positions.sortedBy { it.ply } }
    val evals = remember(positions) { positions.map { it.evalWhite } }
    val currentPly = state.currentPly
    val currentFen = remember(game?.startFen, game?.moves?.size, currentPly, game) { game!!.positionAt(currentPly).fen() }
    val lastMove = if (currentPly > 0) game.moves.getOrNull(currentPly - 1)?.uci?.let { uci ->
        if (uci.length >= 4) {
            val f = com.knightscope.mobile.chess.squareFromName(uci.substring(0, 2))
            val t = com.knightscope.mobile.chess.squareFromName(uci.substring(2, 4))
            if (f != null && t != null) f to t else null
        } else null
    } else null
    val currentEval = positions.firstOrNull { it.ply == currentPly }?.evalWhite
    val currentMove = if (currentPly > 0) record.moves.firstOrNull { it.ply == currentPly - 1 } else null
    val criticalMoments = remember(record) {
        record.moves.filter { it.isCritical }.sortedByDescending { it.winProbDrop }.take(6)
    }
    val practiceColor = game.playerSide ?: ChessColor.WHITE
    val mistakeCount = record.mistakesFor(practiceColor).size

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        ScreenHeader(
            title = "Game review",
            subtitle = "${game.white.ifBlank { "White" }} vs ${game.black.ifBlank { "Black" }} · ${game.resultText()}",
            onBack = onBack,
            trailing = {
                IconButton(onClick = {
                    shareText(context, "KnightScope game PGN", game.toPgn() + "\n\n— Reviewed offline with KnightScope for Android")
                }) {
                    Icon(Icons.Default.Share, contentDescription = "Share PGN", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        )
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Accuracy hero
            KCard(contentPadding = 16.dp) {
                Column {
                    TagLine("ACCURACY REPORT")
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        AccuracySide(
                            name = game.white.ifBlank { "White" },
                            stats = record.white,
                            alignEnd = false,
                            modifier = Modifier.weight(1f)
                        )
                        Text("VS", style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        AccuracySide(
                            name = game.black.ifBlank { "Black" },
                            stats = record.black,
                            alignEnd = true,
                            modifier = Modifier.weight(1f)
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text("Avg loss · White ${record.white.averageCpLoss.toInt()} cp", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("Black ${record.black.averageCpLoss.toInt()} cp", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "${record.moves.size} moves · ${record.engineName} · ${record.preset.replaceFirstChar { it.uppercase() }}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Classification breakdown
            KCard(contentPadding = 14.dp) {
                Column {
                    Text("Move classifications", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(8.dp))
                    val rows = MoveClass.order.filter { (record.white.counts[it] ?: 0) + (record.black.counts[it] ?: 0) > 0 }
                    if (rows.isEmpty()) {
                        Text("No classifications available.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp)) {
                            Text("Move type", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                            Text("White", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(50.dp))
                            Text("Black", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(50.dp))
                        }
                        rows.forEach { id ->
                            val meta = MoveClass.meta(id)
                            val color = Color(meta.colorHex)
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier.size(22.dp).clip(CircleShape).background(color),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(meta.short, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Black, fontFamily = KnightFonts.mono)
                                }
                                Spacer(Modifier.width(8.dp))
                                Text(meta.label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                                Text(
                                    (record.white.counts[id] ?: 0).toString(),
                                    style = MaterialTheme.typography.bodyMedium.copy(fontFamily = KnightFonts.mono),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.width(50.dp)
                                )
                                Text(
                                    (record.black.counts[id] ?: 0).toString(),
                                    style = MaterialTheme.typography.bodyMedium.copy(fontFamily = KnightFonts.mono),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.width(50.dp)
                                )
                            }
                        }
                    }
                }
            }

            record.opening?.let { opening ->
                if (opening.name.isNotBlank()) {
                    KCard(contentPadding = 14.dp) {
                        Column {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                TagLine("OPENING")
                                if (opening.eco.isNotBlank()) {
                                    Spacer(Modifier.width(8.dp))
                                    Pill(text = opening.eco, selected = true)
                                }
                            }
                            Spacer(Modifier.height(5.dp))
                            Text(opening.name, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                            if (opening.moves.isNotEmpty()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    opening.moves.joinToString(" "),
                                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = KnightFonts.mono),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 3,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }

            // Graph + board
            KCard(contentPadding = 14.dp) {
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Evaluation graph", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                        Text(
                            if (currentPly == 0) "Start" else "Move $currentPly",
                            style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    EvalGraph(
                        evals = evals,
                        selectedPly = currentPly,
                        onSelect = vm::selectPly,
                        lineColor = MaterialTheme.colorScheme.primary
                    )
                }
            }

            ChessBoardView(
                fen = currentFen,
                orientation = state.orientation,
                lastMove = lastMove,
                palette = palette,
                interactive = false,
                modifier = Modifier.fillMaxWidth()
            )

            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                EvalPill(eval = currentEval)
                EvalBar(eval = currentEval, modifier = Modifier.weight(1f))
                IconButton(onClick = vm::flipBoard) {
                    Icon(Icons.Default.Flip, contentDescription = "Flip board", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                IconButton(onClick = { vm.selectPly(0) }) { Icon(Icons.Default.SkipPrevious, contentDescription = "Start", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
                IconButton(onClick = { vm.step(-1) }) { Icon(Icons.Default.KeyboardArrowLeft, contentDescription = "Previous", tint = MaterialTheme.colorScheme.onSurface) }
                Text(
                    if (currentPly == 0) "Start position" else "Move $currentPly / ${game.moves.size}",
                    style = MaterialTheme.typography.labelLarge.copy(fontFamily = KnightFonts.mono),
                    color = MaterialTheme.colorScheme.onSurface
                )
                IconButton(onClick = { vm.step(1) }) { Icon(Icons.Default.KeyboardArrowRight, contentDescription = "Next", tint = MaterialTheme.colorScheme.onSurface) }
                IconButton(onClick = { vm.selectPly(game.moves.size) }) { Icon(Icons.Default.SkipNext, contentDescription = "End", tint = MaterialTheme.colorScheme.onSurfaceVariant) }
            }

            currentMove?.let { move -> MoveInsightCard(move = move) }

            if (criticalMoments.isNotEmpty()) {
                KCard(contentPadding = 14.dp) {
                    Column {
                        Text("Critical moments", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.height(8.dp))
                        criticalMoments.forEach { moment ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { vm.selectPly(moment.ply + 1) }
                                    .padding(vertical = 7.dp),
                                verticalAlignment = Alignment.Top
                            ) {
                                ClassificationBadge(classification = moment.classification, showLabel = false)
                                Spacer(Modifier.width(8.dp))
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            "${moment.moveNumber}${if (moment.color == "w") "." else "..."} ${moment.san}",
                                            style = MaterialTheme.typography.labelLarge.copy(fontFamily = KnightFonts.mono),
                                            color = MaterialTheme.colorScheme.onSurface
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            "−${moment.cpLoss} cp",
                                            style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono),
                                            color = Color(moment.classMeta.colorHex)
                                        )
                                    }
                                    Text(
                                        moment.explanation,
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

            // Full move list
            KCard(contentPadding = 14.dp) {
                Column {
                    Text("Every move", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(Modifier.height(10.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        game.moves.forEachIndexed { index, rec ->
                            val ply = index + 1
                            val selected = currentPly == ply
                            val cls = record.moves.firstOrNull { it.ply == index }?.classification
                            val clsColor = cls?.let { Color(MoveClass.meta(it).colorHex) }
                            val bg = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant
                            val fg = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                            val showNumber = index == 0 || game.moves[index - 1].moveNumber != rec.moveNumber || game.moves[index - 1].color == "b"
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(bg)
                                    .clickable { vm.selectPly(ply) }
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
                                    Text(
                                        MoveClass.meta(cls).short,
                                        style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono, fontWeight = FontWeight.Black),
                                        color = if (selected) fg else clsColor ?: MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Spacer(Modifier.width(3.dp))
                                }
                                Text(rec.san, style = MaterialTheme.typography.labelMedium, color = fg)
                            }
                        }
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(
                    text = "Practice mistakes ($mistakeCount)",
                    onClick = onOpenPractice,
                    enabled = mistakeCount > 0,
                    modifier = Modifier.weight(1f)
                )
                SecondaryButton(
                    text = "Share",
                    onClick = { shareText(context, "KnightScope game PGN", game.toPgn()) }
                )
            }
            Text(
                record.accuracyNote,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun AccuracySide(
    name: String,
    stats: com.knightscope.mobile.chess.PlayerStats,
    alignEnd: Boolean,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier,
        horizontalAlignment = if (alignEnd) Alignment.End else Alignment.Start
    ) {
        Text(name, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            if (stats.moveCount == 0) "—" else MoveClassifier.formatAccuracy(stats.accuracy),
            style = MaterialTheme.typography.displaySmall.copy(fontFamily = KnightFonts.mono, fontWeight = FontWeight.Bold),
            color = MaterialTheme.colorScheme.primary
        )
        Text(
            "${stats.moveCount} move${if (stats.moveCount == 1) "" else "s"}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
