package com.knightscope.mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.GameData
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.ui.theme.KnightFonts

@Composable
fun SegmentedTabs(
    tabs: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        tabs.forEach { (key, label) ->
            val active = key == selected
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(14.dp))
                    .background(if (active) MaterialTheme.colorScheme.primary else Color.Transparent)
                    .clickable { onSelect(key) }
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    label,
                    style = MaterialTheme.typography.labelMedium,
                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1
                )
            }
        }
    }
}

@Composable
fun PromotionDialog(
    color: ChessColor,
    onDismiss: () -> Unit,
    onChoose: (PieceType?) -> Unit
) {
    AlertDialog(
        onDismissRequest = { onChoose(null) },
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(24.dp),
        title = { Text("Promote pawn", style = MaterialTheme.typography.titleLarge) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val options = listOf(
                    PieceType.QUEEN to "Queen ♛",
                    PieceType.ROOK to "Rook ♜",
                    PieceType.BISHOP to "Bishop ♝",
                    PieceType.KNIGHT to "Knight ♞"
                )
                options.forEach { (type, label) ->
                    val chosen = Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .clickable { onChoose(type) }
                            .padding(horizontal = 14.dp, vertical = 12.dp)
                    ) {
                        Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
                Text("Promoting to a ${color.label.lowercase()} piece", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
fun GameListCard(
    game: GameData,
    reviewed: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onDelete: (() -> Unit)? = null
) {
    val side = game.playerSide
    val outcome = side?.let { game.outcomeForColor(it) } ?: "unknown"
    val resultLabel = when (outcome) {
        "win" -> "W"
        "loss" -> "L"
        "draw" -> "D"
        else -> "–"
    }
    val resultColor = when (outcome) {
        "win" -> Color(0xFF8BE28B)
        "loss" -> Color(0xFFFF8B6B)
        "draw" -> Color(0xFF9FC4D4)
        else -> Color(0xFF9AA8A1)
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(20.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(resultColor.copy(alpha = 0.16f)),
            contentAlignment = Alignment.Center
        ) {
            Text(resultLabel, color = resultColor, fontWeight = FontWeight.Black, fontSize = 15.sp)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                buildString {
                    append(game.white.ifBlank { "White" })
                    if (game.whiteRating != null) append(" (${game.whiteRating})")
                    append("  vs  ")
                    append(game.black.ifBlank { "Black" })
                    if (game.blackRating != null) append(" (${game.blackRating})")
                },
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Spacer(Modifier.height(3.dp))
            Text(
                listOfNotNull(
                    game.displayDate().takeIf { it.isNotBlank() },
                    game.timeClass.replaceFirstChar { it.uppercase() }.takeIf { it.isNotBlank() },
                    game.opening.takeIf { it.isNotBlank() } ?: game.eco.takeIf { it.isNotBlank() }
                ).joinToString(" · ").ifBlank { "${game.moves.size} moves" },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (reviewed || game.source == "chesscom" || game.source == "coach" || game.source == "fen") {
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (game.source == "chesscom") Pill("Chess.com", background = MaterialTheme.colorScheme.secondaryContainer, foreground = MaterialTheme.colorScheme.onSecondaryContainer)
                    if (game.source == "coach") Pill("Coach", background = MaterialTheme.colorScheme.tertiaryContainer, foreground = MaterialTheme.colorScheme.onTertiaryContainer)
                    if (game.source == "fen") Pill("FEN", background = MaterialTheme.colorScheme.surfaceVariant, foreground = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (reviewed) Pill("Reviewed", selected = true)
                }
            }
        }
        if (onDelete != null) {
            IconButton(onClick = onDelete) {
                Icon(Icons.Default.Delete, contentDescription = "Delete game", tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else {
            Text(game.resultText(), style = MaterialTheme.typography.labelSmall.copy(fontFamily = KnightFonts.mono), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun ConfirmDialog(
    title: String,
    message: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    destructive: Boolean = true
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(24.dp),
        title = { Text(title, style = MaterialTheme.typography.titleLarge) },
        text = { Text(message, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant) },
        confirmButton = {
            TextButton(onClick = { onConfirm(); onDismiss() }) {
                Text(confirmLabel, color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}
