package com.knightscope.mobile.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import com.knightscope.mobile.chess.Color as ChessColor
import com.knightscope.mobile.chess.EvalMath
import com.knightscope.mobile.chess.WhiteEval

@Composable
fun EvalGraph(
    evals: List<WhiteEval>,
    selectedPly: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    lineColor: Color = Color(0xFFC7F36B)
) {
    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(132.dp)
            .pointerInput(evals.size) {
                if (evals.isEmpty()) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown()
                    fun plyFor(x: Float): Int {
                        val fraction = (x / size.width.toFloat()).coerceIn(0f, 1f)
                        return (fraction * (evals.size - 1)).toInt().coerceIn(0, evals.size - 1)
                    }
                    onSelect(plyFor(down.position.x))
                    var change = down
                    while (change.pressed) {
                        onSelect(plyFor(change.position.x))
                        val event = awaitPointerEvent()
                        change = event.changes.firstOrNull { it.id == down.id } ?: break
                        change.consume()
                    }
                }
            }
    ) {
        if (evals.isEmpty()) return@Canvas
        val w = size.width
        val h = size.height
        val padTop = 10f
        val padBottom = 10f
        val usable = h - padTop - padBottom
        fun yFor(eval: WhiteEval): Float {
            val cp = EvalMath.evalToCp(eval).coerceIn(-700, 700)
            val frac = ((cp + 700) / 1400f).coerceIn(0f, 1f)
            return padTop + (1f - frac) * usable
        }
        val midY = padTop + usable / 2f
        drawLine(color = Color(0x33FFFFFF), start = Offset(0f, midY), end = Offset(w, midY), strokeWidth = 1.5f)
        val step = if (evals.size > 1) w / (evals.size - 1) else 0f
        val points = evals.mapIndexed { index, e -> Offset(index * step, yFor(e)) }
        val linePath = Path()
        val fillPath = Path()
        points.forEachIndexed { i, p ->
            if (i == 0) {
                linePath.moveTo(p.x, p.y)
                fillPath.moveTo(p.x, midY)
                fillPath.lineTo(p.x, p.y)
            } else {
                linePath.lineTo(p.x, p.y)
                fillPath.lineTo(p.x, p.y)
            }
        }
        val last = points.last()
        fillPath.lineTo(last.x, midY)
        fillPath.close()
        drawPath(
            path = fillPath,
            brush = Brush.verticalGradient(
                colors = listOf(lineColor.copy(alpha = 0.34f), lineColor.copy(alpha = 0.02f)),
                startY = padTop,
                endY = padTop + usable
            )
        )
        drawPath(linePath, color = lineColor, style = Stroke(width = 2.5f))
        val idx = selectedPly.coerceIn(0, evals.size - 1)
        if (points.isNotEmpty()) {
            val p = points.getOrElse(idx) { points.last() }
            drawLine(color = lineColor.copy(alpha = 0.5f), start = Offset(p.x, 0f), end = Offset(p.x, h), strokeWidth = 1.5f)
            drawCircle(color = Color(0xFF0E1B17), radius = 6f, center = p)
            drawCircle(color = lineColor, radius = 4f, center = p)
        }
    }
}
