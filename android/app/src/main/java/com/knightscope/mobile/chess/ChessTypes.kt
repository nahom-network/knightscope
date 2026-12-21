package com.knightscope.mobile.chess

enum class Color {
    WHITE, BLACK;

    fun opposite(): Color = if (this == WHITE) BLACK else WHITE
    fun isWhite(): Boolean = this == WHITE
    val fen: Char get() = if (this == WHITE) 'w' else 'b'
    val label: String get() = if (this == WHITE) "White" else "Black"
}

enum class PieceType(val letter: Char, val fen: Char, val points: Int) {
    PAWN('P', 'P', 1),
    KNIGHT('N', 'N', 3),
    BISHOP('B', 'B', 3),
    ROOK('R', 'R', 5),
    QUEEN('Q', 'Q', 9),
    KING('K', 'K', 0)
}

data class Piece(val color: Color, val type: PieceType) {
    val fen: Char
        get() = if (color == Color.WHITE) type.fen else type.fen.lowercaseChar()

    companion object {
        fun fromFen(c: Char): Piece? {
            val type = when (c.uppercaseChar()) {
                'P' -> PieceType.PAWN
                'N' -> PieceType.KNIGHT
                'B' -> PieceType.BISHOP
                'R' -> PieceType.ROOK
                'Q' -> PieceType.QUEEN
                'K' -> PieceType.KING
                else -> return null
            }
            return Piece(if (c.isUpperCase()) Color.WHITE else Color.BLACK, type)
        }
    }
}

enum class MoveFlag { NORMAL, DOUBLE_PAWN, KING_CASTLE, QUEEN_CASTLE, EN_PASSANT, PROMOTION }

data class Move(
    val from: Int,
    val to: Int,
    val promotion: PieceType? = null,
    val flag: MoveFlag = MoveFlag.NORMAL
) {
    val isCaptureFlag: Boolean get() = flag == MoveFlag.EN_PASSANT
    fun uci(): String {
        val base = squareName(from) + squareName(to)
        return if (promotion != null) base + promotion.letter.lowercaseChar() else base
    }

    override fun toString(): String = uci()
}

fun fileOf(square: Int): Int = square and 7
fun rankOf(square: Int): Int = square ushr 3
fun squareOf(file: Int, rank: Int): Int = rank * 8 + file
fun squareName(square: Int): String = "${'a' + fileOf(square)}${rankOf(square) + 1}"

fun squareFromName(name: String): Int? {
    if (name.length < 2) return null
    val f = name[0].lowercaseChar() - 'a'
    val r = name[1] - '1'
    if (f !in 0..7 || r !in 0..7) return null
    return squareOf(f, r)
}

fun promotionFromChar(c: Char): PieceType? = when (c.lowercaseChar()) {
    'q' -> PieceType.QUEEN
    'r' -> PieceType.ROOK
    'b' -> PieceType.BISHOP
    'n' -> PieceType.KNIGHT
    else -> null
}

/** A small helper for pretty notation of a result. */
data class GameResult(val winner: Color?, val text: String) {
    val isDraw: Boolean get() = winner == null
}
