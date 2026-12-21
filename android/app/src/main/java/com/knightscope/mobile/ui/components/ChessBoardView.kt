package com.knightscope.mobile.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.knightscope.mobile.chess.ChessPosition
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.PieceType
import com.knightscope.mobile.ui.theme.BoardPalette
import com.knightscope.mobile.ui.theme.BoardPalettes
import kotlin.math.roundToInt

private data class DragVisual(val from: Int, val position: Offset)

private fun pieceGlyph(type: PieceType): String = when (type) {
    PieceType.KING -> "\u265A"
    PieceType.QUEEN -> "\u265B"
    PieceType.ROOK -> "\u265C"
    PieceType.BISHOP -> "\u265D"
    PieceType.KNIGHT -> "\u265E"
    PieceType.PAWN -> "\u265F"
}

private fun visualToSquare(x: Float, y: Float, width: Float, height: Float, orientation: ChessColor): Int? {
    val cellW = width / 8f
    val cellH = height / 8f
    val col = (x / cellW).toInt()
    val row = (y / cellH).toInt()
    if (col !in 0..7 || row !in 0..7) return null
    val file = if (orientation == ChessColor.WHITE) col else 7 - col
    val rank = if (orientation == ChessColor.WHITE) 7 - row else row
    return rank * 8 + file
}

@Composable
fun ChessBoardView(
    fen: String,
    orientation: ChessColor = ChessColor.WHITE,
    selectedSquare: Int? = null,
    legalTargets: Set<Int> = emptySet(),
    lastMove: Pair<Int, Int>? = null,
    palette: BoardPalette = BoardPalettes.Aurora,
    interactive: Boolean = true,
    onSquareTap: (Int) -> Unit = {},
    onMoveAttempt: (Int, Int) -> Unit = { _, _ -> },
    modifier: Modifier = Modifier
) {
    val position = remember(fen) {
        try { ChessPosition.fromFen(fen) } catch (_: Exception) { null }
    }
    val checkSquare = remember(fen, position) {
        if (position != null && position.isInCheck()) position.kingSquare(position.turn) else null
    }
    var dragVisual by remember { mutableStateOf<DragVisual?>(null) }
    val textMeasurer = rememberTextMeasurer()
    val density = LocalDensity.current

    BoxWithConstraints(
        modifier = modifier
            .aspectRatio(1f)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.dark)
    ) {
        val squareWidth = maxWidth / 8
        val squarePx = with(density) { squareWidth.toPx() }

        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(fen, orientation, interactive) {
                    if (!interactive) return@pointerInput
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val downSq = visualToSquare(down.position.x, down.position.y, size.width.toFloat(), size.height.toFloat(), orientation)
                        val pos = position
                        val ownPiece = downSq != null && pos != null && pos.pieceAt(downSq)?.color == pos.turn
                        var dragged = false
                        if (ownPiece) dragVisual = DragVisual(downSq!!, down.position)
                        var lastChange = down
                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            lastChange = change
                            if (!change.pressed) break
                            if (ownPiece) {
                                if ((change.position - down.position).getDistance() > viewConfiguration.touchSlop) dragged = true
                                if (dragged) {
                                    dragVisual = DragVisual(downSq!!, change.position)
                                    change.consume()
                                }
                            }
                        }
                        dragVisual = null
                        if (ownPiece) {
                            if (dragged) {
                                val to = visualToSquare(lastChange.position.x, lastChange.position.y, size.width.toFloat(), size.height.toFloat(), orientation)
                                if (to != null && to != downSq) onMoveAttempt(downSq!!, to) else onSquareTap(downSq!!)
                            } else {
                                onSquareTap(downSq!!)
                            }
                        } else if (lastChange.position != down.position) {
                            val upSq = visualToSquare(lastChange.position.x, lastChange.position.y, size.width.toFloat(), size.height.toFloat(), orientation)
                            if (upSq != null) onSquareTap(upSq)
                        } else if (downSq != null) {
                            onSquareTap(downSq)
                        }
                    }
                }
        ) {
            val sq = size.width / 8f
            for (row in 0..7) {
                for (col in 0..7) {
                    val file = if (orientation == ChessColor.WHITE) col else 7 - col
                    val rank = if (orientation == ChessColor.WHITE) 7 - row else row
                    val square = rank * 8 + file
                    val light = (file + rank) % 2 == 1
                    val base = if (light) palette.light else palette.dark
                    drawRect(color = base, topLeft = Offset(col * sq, row * sq), size = Size(sq, sq))
                    if (lastMove != null && (square == lastMove.first || square == lastMove.second)) {
                        drawRect(color = palette.accent.copy(alpha = 0.28f), topLeft = Offset(col * sq, row * sq), size = Size(sq, sq))
                    }
                    if (square == selectedSquare) {
                        drawRect(color = palette.select.copy(alpha = 0.5f), topLeft = Offset(col * sq, row * sq), size = Size(sq, sq))
                    }
                    if (square == checkSquare) {
                        drawCircle(
                            color = palette.check.copy(alpha = 0.55f),
                            radius = sq * 0.48f,
                            center = Offset(col * sq + sq / 2, row * sq + sq / 2)
                        )
                    }
                    if (legalTargets.contains(square)) {
                        val center = Offset(col * sq + sq / 2, row * sq + sq / 2)
                        val occupied = position?.pieceAt(square) != null || (position?.epSquare == square)
                        if (occupied) {
                            drawCircle(
                                color = palette.accent.copy(alpha = 0.85f),
                                radius = sq * 0.43f,
                                center = center,
                                style = Stroke(width = sq * 0.075f)
                            )
                        } else {
                            drawCircle(
                                color = palette.accent.copy(alpha = 0.75f),
                                radius = sq * 0.17f,
                                center = center
                            )
                        }
                    }
                }
            }
            // Board coordinates
            val coordStyle = TextStyle(fontSize = (sq * 0.17f).toSp(), fontWeight = FontWeight.Bold)
            for (i in 0..7) {
                // files on bottom row
                val file = if (orientation == ChessColor.WHITE) i else 7 - i
                val bottomRank = if (orientation == ChessColor.WHITE) 0 else 7
                val fileLabel = ('a' + file).toString()
                val fileLight = (file + bottomRank) % 2 == 1
                drawText(
                    textMeasurer = textMeasurer,
                    text = fileLabel,
                    topLeft = Offset(i * sq + sq * 0.05f, 8f * sq - sq * 0.21f),
                    style = coordStyle.copy(color = (if (fileLight) palette.dark else palette.light).copy(alpha = 0.85f))
                )
                // ranks on left column
                val rank = if (orientation == ChessColor.WHITE) 7 - i else i
                val leftFile = if (orientation == ChessColor.WHITE) 0 else 7
                val rankLabel = (rank + 1).toString()
                val rankLight = (leftFile + rank) % 2 == 1
                drawText(
                    textMeasurer = textMeasurer,
                    text = rankLabel,
                    topLeft = Offset(sq * 0.05f, i * sq + sq * 0.03f),
                    style = coordStyle.copy(color = (if (rankLight) palette.dark else palette.light).copy(alpha = 0.85f))
                )
            }
        }

        if (position != null) {
            for (rank in 0..7) {
                for (file in 0..7) {
                    val square = rank * 8 + file
                    val piece = position.pieceAt(square) ?: continue
                    if (dragVisual?.from == square) continue
                    val col = if (orientation == ChessColor.WHITE) file else 7 - file
                    val row = if (orientation == ChessColor.WHITE) 7 - rank else rank
                    val glyphSize = with(density) { (squareWidth.toPx() * 0.76f).toSp() }
                    val color = if (piece.color == ChessColor.WHITE) palette.whitePiece else palette.blackPiece
                    val shadowColor = if (piece.color == ChessColor.WHITE) palette.whitePieceShadow else palette.blackPieceShadow
                    Box(
                        modifier = Modifier
                            .offset(x = squareWidth * col, y = squareWidth * row)
                            .size(squareWidth),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = pieceGlyph(piece.type),
                            fontSize = glyphSize,
                            color = color,
                            style = TextStyle(
                                shadow = Shadow(color = shadowColor, offset = Offset(1.5f, 2f), blurRadius = 2.5f)
                            ),
                            maxLines = 1
                        )
                    }
                }
            }
        }

        dragVisual?.let { drag ->
            val piece = position?.pieceAt(drag.from)
            if (piece != null) {
                val glyphSize = with(density) { (squarePx * 0.86f).toSp() }
                val color = if (piece.color == ChessColor.WHITE) palette.whitePiece else palette.blackPiece
                val shadowColor = if (piece.color == ChessColor.WHITE) palette.whitePieceShadow else palette.blackPieceShadow
                Box(
                    modifier = Modifier.offset {
                        IntOffset(
                            (drag.position.x - squarePx / 2f).roundToInt(),
                            (drag.position.y - squarePx / 2f).roundToInt()
                        )
                    },
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = pieceGlyph(piece.type),
                        fontSize = glyphSize,
                        color = color,
                        style = TextStyle(shadow = Shadow(color = shadowColor, offset = Offset(2f, 4f), blurRadius = 6f))
                    )
                }
            }
        }
    }
}
