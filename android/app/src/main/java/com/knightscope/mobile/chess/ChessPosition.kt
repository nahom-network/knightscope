package com.knightscope.mobile.chess

/**
 * Complete chess rules implementation with legal move generation, FEN, SAN, PGN helpers,
 * and make/unmake support for the built-in search engine.
 *
 * Squares are 0..63: a1 = 0, h1 = 7, a8 = 56, h8 = 63.
 */
class ChessPosition private constructor() {

    val board: Array<Piece?> = arrayOfNulls(64)
    var turn: Color = Color.WHITE
        private set
    var castling: Int = 0
        private set
    var epSquare: Int? = null
        private set
    var halfmoveClock: Int = 0
        private set
    var fullmoveNumber: Int = 1
        private set

    private data class Undo(
        val move: Move,
        val movedPiece: Piece,
        val captured: Piece?,
        val capturedSquare: Int,
        val castling: Int,
        val epSquare: Int?,
        val halfmove: Int,
        val fullmove: Int,
        val rookFrom: Int? = null,
        val rookTo: Int? = null
    )

    private val undoStack = ArrayDeque<Undo>()

    fun copy(): ChessPosition {
        val copy = ChessPosition()
        for (i in 0 until 64) copy.board[i] = board[i]
        copy.turn = turn
        copy.castling = castling
        copy.epSquare = epSquare
        copy.halfmoveClock = halfmoveClock
        copy.fullmoveNumber = fullmoveNumber
        return copy
    }

    fun pieceAt(square: Int): Piece? = board[square]

    fun kingSquare(color: Color): Int {
        for (i in 0 until 64) {
            val p = board[i]
            if (p != null && p.color == color && p.type == PieceType.KING) return i
        }
        return -1
    }

    fun isInCheck(color: Color = turn): Boolean {
        val king = kingSquare(color)
        return king >= 0 && isSquareAttacked(king, color.opposite())
    }

    fun isSquareAttacked(square: Int, by: Color): Boolean {
        val file = fileOf(square)
        val rank = rankOf(square)

        // Pawn attacks
        if (by == Color.WHITE) {
            if (rank > 0) {
                if (file > 0) {
                    val p = board[square - 9]
                    if (p != null && p.color == Color.WHITE && p.type == PieceType.PAWN) return true
                }
                if (file < 7) {
                    val p = board[square - 7]
                    if (p != null && p.color == Color.WHITE && p.type == PieceType.PAWN) return true
                }
            }
        } else {
            if (rank < 7) {
                if (file > 0) {
                    val p = board[square + 7]
                    if (p != null && p.color == Color.BLACK && p.type == PieceType.PAWN) return true
                }
                if (file < 7) {
                    val p = board[square + 9]
                    if (p != null && p.color == Color.BLACK && p.type == PieceType.PAWN) return true
                }
            }
        }

        // Knight attacks
        val knightOffsets = intArrayOf(1, 2, 2, 1, 2, -1, 1, -2, -1, -2, -2, -1, -2, 1, -1, 2)
        for (i in knightOffsets.indices step 2) {
            val nf = file + knightOffsets[i]
            val nr = rank + knightOffsets[i + 1]
            if (nf in 0..7 && nr in 0..7) {
                val p = board[nr * 8 + nf]
                if (p != null && p.color == by && p.type == PieceType.KNIGHT) return true
            }
        }

        // King attacks
        for (df in -1..1) for (dr in -1..1) {
            if (df == 0 && dr == 0) continue
            val nf = file + df
            val nr = rank + dr
            if (nf in 0..7 && nr in 0..7) {
                val p = board[nr * 8 + nf]
                if (p != null && p.color == by && p.type == PieceType.KING) return true
            }
        }

        // Sliding attacks
        val diag = intArrayOf(1, 1, 1, -1, -1, 1, -1, -1)
        for (i in diag.indices step 2) {
            var nf = file + diag[i]
            var nr = rank + diag[i + 1]
            while (nf in 0..7 && nr in 0..7) {
                val p = board[nr * 8 + nf]
                if (p != null) {
                    if (p.color == by && (p.type == PieceType.BISHOP || p.type == PieceType.QUEEN)) return true
                    break
                }
                nf += diag[i]
                nr += diag[i + 1]
            }
        }
        val ortho = intArrayOf(1, 0, -1, 0, 0, 1, 0, -1)
        for (i in ortho.indices step 2) {
            var nf = file + ortho[i]
            var nr = rank + ortho[i + 1]
            while (nf in 0..7 && nr in 0..7) {
                val p = board[nr * 8 + nf]
                if (p != null) {
                    if (p.color == by && (p.type == PieceType.ROOK || p.type == PieceType.QUEEN)) return true
                    break
                }
                nf += ortho[i]
                nr += ortho[i + 1]
            }
        }
        return false
    }

    fun pseudoLegalMoves(capturesOnly: Boolean = false): List<Move> {
        val moves = ArrayList<Move>(64)
        for (from in 0 until 64) {
            val piece = board[from] ?: continue
            if (piece.color != turn) continue
            when (piece.type) {
                PieceType.PAWN -> genPawnMoves(from, piece, moves, capturesOnly)
                PieceType.KNIGHT -> genSteps(from, piece, knightDeltas, moves, capturesOnly)
                PieceType.BISHOP -> genSlides(from, piece, bishopDirs, moves, capturesOnly)
                PieceType.ROOK -> genSlides(from, piece, rookDirs, moves, capturesOnly)
                PieceType.QUEEN -> genSlides(from, piece, queenDirs, moves, capturesOnly)
                PieceType.KING -> genKingMoves(from, piece, moves, capturesOnly)
            }
        }
        return moves
    }

    private fun genPawnMoves(from: Int, piece: Piece, moves: MutableList<Move>, capturesOnly: Boolean) {
        val white = piece.color == Color.WHITE
        val dir = if (white) 8 else -8
        val startRank = if (white) 1 else 6
        val promoRank = if (white) 7 else 0
        val rank = rankOf(from)
        val file = fileOf(from)

        val one = from + dir
        if (one in 0..63 && board[one] == null) {
            if (!capturesOnly) {
                if (rankOf(one) == promoRank) addPromotions(from, one, moves)
                else moves.add(Move(from, one))
                if (rank == startRank && board[one + dir] == null) {
                    moves.add(Move(from, one + dir, flag = MoveFlag.DOUBLE_PAWN))
                }
            }
        }
        for (df in intArrayOf(-1, 1)) {
            val nf = file + df
            if (nf !in 0..7) continue
            val to = (rankOf(from) + if (white) 1 else -1) * 8 + nf
            if (to !in 0..63) continue
            val target = board[to]
            if (target != null && target.color != piece.color) {
                if (rankOf(to) == promoRank) addPromotions(from, to, moves)
                else moves.add(Move(from, to))
            } else if (target == null && to == epSquare) {
                moves.add(Move(from, to, flag = MoveFlag.EN_PASSANT))
            }
        }
    }

    private fun addPromotions(from: Int, to: Int, moves: MutableList<Move>) {
        moves.add(Move(from, to, PieceType.QUEEN, MoveFlag.PROMOTION))
        moves.add(Move(from, to, PieceType.ROOK, MoveFlag.PROMOTION))
        moves.add(Move(from, to, PieceType.BISHOP, MoveFlag.PROMOTION))
        moves.add(Move(from, to, PieceType.KNIGHT, MoveFlag.PROMOTION))
    }

    private fun genSteps(from: Int, piece: Piece, deltas: IntArray, moves: MutableList<Move>, capturesOnly: Boolean) {
        val f = fileOf(from)
        val r = rankOf(from)
        for (i in deltas.indices step 2) {
            val nf = f + deltas[i]
            val nr = r + deltas[i + 1]
            if (nf !in 0..7 || nr !in 0..7) continue
            val to = nr * 8 + nf
            val target = board[to]
            if (target != null && target.color == piece.color) continue
            if (target == null && capturesOnly) continue
            moves.add(Move(from, to))
        }
    }

    private fun genSlides(from: Int, piece: Piece, dirs: IntArray, moves: MutableList<Move>, capturesOnly: Boolean) {
        val f = fileOf(from)
        val r = rankOf(from)
        for (i in dirs.indices step 2) {
            var nf = f + dirs[i]
            var nr = r + dirs[i + 1]
            while (nf in 0..7 && nr in 0..7) {
                val to = nr * 8 + nf
                val target = board[to]
                if (target == null) {
                    if (!capturesOnly) moves.add(Move(from, to))
                } else {
                    if (target.color != piece.color) moves.add(Move(from, to))
                    break
                }
                nf += dirs[i]
                nr += dirs[i + 1]
            }
        }
    }

    private fun genKingMoves(from: Int, piece: Piece, moves: MutableList<Move>, capturesOnly: Boolean) {
        genSteps(from, piece, kingDeltas, moves, capturesOnly)
        if (capturesOnly) return
        val white = piece.color == Color.WHITE
        val enemy = piece.color.opposite()
        if (white && from == 4) {
            if ((castling and WHITE_KINGSIDE) != 0 && board[5] == null && board[6] == null &&
                board[7] == Piece(Color.WHITE, PieceType.ROOK) &&
                !isSquareAttacked(4, enemy) && !isSquareAttacked(5, enemy) && !isSquareAttacked(6, enemy)
            ) moves.add(Move(4, 6, flag = MoveFlag.KING_CASTLE))
            if ((castling and WHITE_QUEENSIDE) != 0 && board[3] == null && board[2] == null && board[1] == null &&
                board[0] == Piece(Color.WHITE, PieceType.ROOK) &&
                !isSquareAttacked(4, enemy) && !isSquareAttacked(3, enemy) && !isSquareAttacked(2, enemy)
            ) moves.add(Move(4, 2, flag = MoveFlag.QUEEN_CASTLE))
        } else if (!white && from == 60) {
            if ((castling and BLACK_KINGSIDE) != 0 && board[61] == null && board[62] == null &&
                board[63] == Piece(Color.BLACK, PieceType.ROOK) &&
                !isSquareAttacked(60, enemy) && !isSquareAttacked(61, enemy) && !isSquareAttacked(62, enemy)
            ) moves.add(Move(60, 62, flag = MoveFlag.KING_CASTLE))
            if ((castling and BLACK_QUEENSIDE) != 0 && board[59] == null && board[58] == null && board[57] == null &&
                board[56] == Piece(Color.BLACK, PieceType.ROOK) &&
                !isSquareAttacked(60, enemy) && !isSquareAttacked(59, enemy) && !isSquareAttacked(58, enemy)
            ) moves.add(Move(60, 58, flag = MoveFlag.QUEEN_CASTLE))
        }
    }

    fun legalMoves(): List<Move> {
        val pseudo = pseudoLegalMoves()
        val legal = ArrayList<Move>(pseudo.size)
        val mover = turn
        for (m in pseudo) {
            makeMoveUnchecked(m)
            val king = kingSquare(mover)
            val valid = king >= 0 && !isSquareAttacked(king, mover.opposite())
            undoMoveUnchecked()
            if (valid) legal.add(m)
        }
        return legal
    }

    fun legalMovesFrom(from: Int): List<Move> = legalMoves().filter { it.from == from }

    fun isCheckmate(): Boolean = isInCheck() && legalMoves().isEmpty()
    fun isStalemate(): Boolean = !isInCheck() && legalMoves().isEmpty()
    fun isFiftyMoveRule(): Boolean = halfmoveClock >= 100
    fun isInsufficientMaterial(): Boolean {
        var pieces = 0
        val minors = ArrayList<Piece>()
        for (p in board) {
            if (p == null || p.type == PieceType.KING) continue
            when (p.type) {
                PieceType.PAWN, PieceType.ROOK, PieceType.QUEEN -> return false
                PieceType.KNIGHT, PieceType.BISHOP -> { pieces++; minors.add(p) }
                else -> {}
            }
        }
        if (pieces == 0) return true
        if (pieces == 1) return true
        // K+B vs K+B with bishops on same colored squares is a draw.
        if (pieces == 2 && minors.all { it.type == PieceType.BISHOP } && minors[0].color != minors[1].color) {
            val squares = ArrayList<Int>()
            for (i in 0 until 64) {
                val p = board[i]
                if (p != null && p.type == PieceType.BISHOP) squares.add(i)
            }
            if (squares.size == 2) {
                val c0 = (fileOf(squares[0]) + rankOf(squares[0])) % 2
                val c1 = (fileOf(squares[1]) + rankOf(squares[1])) % 2
                return c0 == c1
            }
        }
        return false
    }

    fun isGameOver(): Boolean = legalMoves().isEmpty() || isFiftyMoveRule() || isInsufficientMaterial()

    fun resultText(): String = when {
        isCheckmate() -> if (turn == Color.WHITE) "0-1" else "1-0"
        isStalemate() || isInsufficientMaterial() || isFiftyMoveRule() -> "1/2-1/2"
        else -> "*"
    }

    fun makeMove(move: Move): Boolean {
        val legal = legalMoves().firstOrNull {
            it.from == move.from && it.to == move.to && it.promotion == move.promotion && it.flag == move.flag
        } ?: legalMoves().firstOrNull {
            it.from == move.from && it.to == move.to && (it.promotion == move.promotion || it.promotion == null || it.promotion == PieceType.QUEEN)
        } ?: return false
        makeMoveUnchecked(legal)
        return true
    }

    fun makeMoveUnchecked(move: Move) {
        val moved = board[move.from] ?: return
        val moverColor = moved.color
        val dir = if (moverColor == Color.WHITE) 8 else -8
        var capturedSquare = move.to
        if (move.flag == MoveFlag.EN_PASSANT) capturedSquare = move.to - dir
        val captured = board[capturedSquare]

        var rookFrom: Int? = null
        var rookTo: Int? = null
        val undo = Undo(move, moved, captured, capturedSquare, castling, epSquare, halfmoveClock, fullmoveNumber)
        if (move.flag == MoveFlag.KING_CASTLE) {
            rookFrom = if (moverColor == Color.WHITE) 7 else 63
            rookTo = if (moverColor == Color.WHITE) 5 else 61
        } else if (move.flag == MoveFlag.QUEEN_CASTLE) {
            rookFrom = if (moverColor == Color.WHITE) 0 else 56
            rookTo = if (moverColor == Color.WHITE) 3 else 59
        }
        undoStack.addLast(undo.copy(rookFrom = rookFrom, rookTo = rookTo))

        board[move.from] = null
        if (captured != null && move.flag == MoveFlag.EN_PASSANT) board[capturedSquare] = null
        if (rookFrom != null && rookTo != null) {
            board[rookTo] = board[rookFrom]
            board[rookFrom] = null
        }
        board[move.to] = if (move.promotion != null) Piece(moverColor, move.promotion) else moved

        // Update castling rights
        var rights = castling
        if (moved.type == PieceType.KING) {
            rights = if (moverColor == Color.WHITE) rights and (BLACK_KINGSIDE or BLACK_QUEENSIDE)
            else rights and (WHITE_KINGSIDE or WHITE_QUEENSIDE)
        }
        if (moved.type == PieceType.ROOK) {
            when (move.from) {
                0 -> rights = rights and WHITE_QUEENSIDE.inv()
                7 -> rights = rights and WHITE_KINGSIDE.inv()
                56 -> rights = rights and BLACK_QUEENSIDE.inv()
                63 -> rights = rights and BLACK_KINGSIDE.inv()
            }
        }
        // If a rook was captured on its home square, clear that right.
        when (capturedSquare) {
            0 -> if (captured?.type == PieceType.ROOK && captured.color == Color.WHITE) rights = rights and WHITE_QUEENSIDE.inv()
            7 -> if (captured?.type == PieceType.ROOK && captured.color == Color.WHITE) rights = rights and WHITE_KINGSIDE.inv()
            56 -> if (captured?.type == PieceType.ROOK && captured.color == Color.BLACK) rights = rights and BLACK_QUEENSIDE.inv()
            63 -> if (captured?.type == PieceType.ROOK && captured.color == Color.BLACK) rights = rights and BLACK_KINGSIDE.inv()
        }
        castling = rights
        epSquare = if (move.flag == MoveFlag.DOUBLE_PAWN) (move.from + move.to) / 2 else null
        if (moved.type == PieceType.PAWN || captured != null) halfmoveClock = 0 else halfmoveClock++
        if (turn == Color.BLACK) fullmoveNumber++
        turn = turn.opposite()
    }

    fun undoMove(): Boolean {
        undoMoveUnchecked()
        return true
    }

    fun undoMoveUnchecked() {
        val undo = undoStack.removeLastOrNull() ?: return
        val move = undo.move
        // Remove whatever landed on the destination (promoted piece or normal piece).
        board[move.to] = null
        board[move.from] = undo.movedPiece
        if (undo.captured != null) board[undo.capturedSquare] = undo.captured
        if (undo.rookFrom != null && undo.rookTo != null) {
            board[undo.rookFrom] = board[undo.rookTo]
            board[undo.rookTo] = null
        }
        castling = undo.castling
        epSquare = undo.epSquare
        halfmoveClock = undo.halfmove
        fullmoveNumber = undo.fullmove
        turn = turn.opposite()
    }

    fun perft(depth: Int): Long {
        if (depth == 0) return 1L
        val moves = legalMoves()
        if (depth == 1) return moves.size.toLong()
        var nodes = 0L
        for (m in moves) {
            makeMoveUnchecked(m)
            nodes += perft(depth - 1)
            undoMoveUnchecked()
        }
        return nodes
    }

    fun fen(): String {
        val sb = StringBuilder(80)
        for (rank in 7 downTo 0) {
            var empty = 0
            for (file in 0..7) {
                val p = board[rank * 8 + file]
                if (p == null) empty++
                else {
                    if (empty > 0) { sb.append(empty); empty = 0 }
                    sb.append(p.fen)
                }
            }
            if (empty > 0) sb.append(empty)
            if (rank > 0) sb.append('/')
        }
        sb.append(' ').append(turn.fen).append(' ')
        if (castling == 0) sb.append('-') else {
            if ((castling and WHITE_KINGSIDE) != 0) sb.append('K')
            if ((castling and WHITE_QUEENSIDE) != 0) sb.append('Q')
            if ((castling and BLACK_KINGSIDE) != 0) sb.append('k')
            if ((castling and BLACK_QUEENSIDE) != 0) sb.append('q')
        }
        sb.append(' ').append(epSquare?.let { squareName(it) } ?: "-")
        sb.append(' ').append(halfmoveClock).append(' ').append(fullmoveNumber)
        return sb.toString()
    }

    /** Position key ignoring move clocks, used for repetition detection. */
    fun positionKey(): String {
        val parts = fen().split(' ')
        return parts.take(4).joinToString(" ")
    }

    /** Adds UCI move to the position. Returns null if illegal. */
    fun moveFromUci(uci: String): Move? {
        if (uci.length < 4) return null
        val from = squareFromName(uci.substring(0, 2)) ?: return null
        val to = squareFromName(uci.substring(2, 4)) ?: return null
        val promo = if (uci.length >= 5) promotionFromChar(uci[4]) else null
        val candidates = legalMoves().filter { it.from == from && it.to == to }
        if (candidates.isEmpty()) return null
        if (promo != null) return candidates.firstOrNull { it.promotion == promo }
        return candidates.firstOrNull { it.promotion == null } ?: candidates.firstOrNull { it.promotion == PieceType.QUEEN }
    }

    fun applyUci(uci: String): Move? {
        val move = moveFromUci(uci) ?: return null
        makeMoveUnchecked(move)
        return move
    }

    fun moveToSan(move: Move): String {
        val piece = board[move.from] ?: return move.uci()
        val san = when {
            move.flag == MoveFlag.KING_CASTLE -> "O-O"
            move.flag == MoveFlag.QUEEN_CASTLE -> "O-O-O"
            else -> {
                val isCapture = board[move.to] != null || move.flag == MoveFlag.EN_PASSANT
                val sb = StringBuilder()
                if (piece.type == PieceType.PAWN) {
                    if (isCapture) sb.append(fileOf(move.from).let { ('a' + it) }).append('x')
                    sb.append(squareName(move.to))
                    if (move.promotion != null) sb.append('=').append(move.promotion.letter)
                } else {
                    sb.append(piece.type.letter)
                    val others = legalMoves().filter {
                        it.to == move.to && it.from != move.from && board[it.from]?.type == piece.type &&
                            board[it.from]?.color == piece.color
                    }
                    if (others.isNotEmpty()) {
                        val sameFile = others.any { fileOf(it.from) == fileOf(move.from) }
                        val sameRank = others.any { rankOf(it.from) == rankOf(move.from) }
                        if (!sameFile) sb.append(('a' + fileOf(move.from)))
                        else if (!sameRank) sb.append(rankOf(move.from) + 1)
                        else sb.append(squareName(move.from))
                    }
                    if (isCapture) sb.append('x')
                    sb.append(squareName(move.to))
                }
                sb.toString()
            }
        }
        makeMoveUnchecked(move)
        val suffix = if (isInCheck()) {
            if (legalMoves().isEmpty()) "#" else "+"
        } else ""
        undoMoveUnchecked()
        return san + suffix
    }

    fun moveFromSan(sanRaw: String): Move? {
        val san = sanRaw.trim()
            .replace("0-0-0", "O-O-O")
            .replace("0-0", "O-O")
            .replace(Regex("[!?]+$"), "")
            .removeSuffix("e.p.")
            .trim()
        if (san.isEmpty()) return null
        val stripped = san.removeSuffix("+").removeSuffix("#")
        val legal = legalMoves()
        // Exact SAN match (tolerant of +/# and 0-0 style).
        for (m in legal) {
            val candidate = moveToSan(m).removeSuffix("+").removeSuffix("#")
            if (candidate == stripped) return m
            if (candidate.replace("=", "") == stripped.replace("=", "")) return m
        }
        // Accept coordinate/UCI notation such as e2e4 or e7e8q.
        moveFromUci(san.lowercase())?.let { return it }
        // Tolerant fallback for annotation-less SAN.
        val cleaned = stripped.replace("x", "").replace("=", "")
        for (m in legal) {
            val candidate = moveToSan(m).removeSuffix("+").removeSuffix("#").replace("x", "").replace("=", "")
            if (candidate == cleaned) return m
        }
        return null
    }

    companion object {
        const val WHITE_KINGSIDE = 1
        const val WHITE_QUEENSIDE = 2
        const val BLACK_KINGSIDE = 4
        const val BLACK_QUEENSIDE = 8

        private val knightDeltas = intArrayOf(1, 2, 2, 1, 2, -1, 1, -2, -1, -2, -2, -1, -2, 1, -1, 2)
        private val kingDeltas = intArrayOf(1, 0, 1, 1, 0, 1, -1, 1, -1, 0, -1, -1, 0, -1, 1, -1)
        private val bishopDirs = intArrayOf(1, 1, 1, -1, -1, 1, -1, -1)
        private val rookDirs = intArrayOf(1, 0, -1, 0, 0, 1, 0, -1)
        private val queenDirs = intArrayOf(1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1)

        fun start(): ChessPosition = fromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")

        fun fromFen(fenRaw: String): ChessPosition {
            val fen = fenRaw.trim()
            val parts = fen.split(Regex("\\s+"))
            require(parts.size >= 4) { "FEN needs at least 4 fields" }
            val pos = ChessPosition()
            val ranks = parts[0].split('/')
            require(ranks.size == 8) { "FEN board must have 8 ranks" }
            for (r in 0..7) {
                val rankIdx = 7 - r
                var file = 0
                for (c in ranks[r]) {
                    if (c.isDigit()) {
                        val n = c - '0'
                        require(n in 1..8) { "Invalid empty count in FEN" }
                        file += n
                        require(file <= 8) { "FEN rank has too many squares" }
                    } else {
                        val p = Piece.fromFen(c) ?: throw IllegalArgumentException("Invalid piece '$c' in FEN")
                        require(file < 8) { "FEN rank has too many squares" }
                        pos.board[rankIdx * 8 + file] = p
                        file++
                    }
                }
                require(file == 8) { "FEN rank ${8 - r} does not contain 8 squares" }
            }
            require(pos.board.count { it == Piece(Color.WHITE, PieceType.KING) } == 1) { "FEN must have exactly one white king" }
            require(pos.board.count { it == Piece(Color.BLACK, PieceType.KING) } == 1) { "FEN must have exactly one black king" }
            for (f in 0..7) {
                require(pos.board[f]?.type != PieceType.PAWN && pos.board[56 + f]?.type != PieceType.PAWN) {
                    "Pawns cannot be on the first or eighth rank"
                }
            }
            pos.turn = when (parts[1]) {
                "w" -> Color.WHITE
                "b" -> Color.BLACK
                else -> throw IllegalArgumentException("Invalid side to move")
            }
            pos.castling = 0
            if (parts[2] != "-") {
                for (c in parts[2]) {
                    when (c) {
                        'K' -> pos.castling = pos.castling or WHITE_KINGSIDE
                        'Q' -> pos.castling = pos.castling or WHITE_QUEENSIDE
                        'k' -> pos.castling = pos.castling or BLACK_KINGSIDE
                        'q' -> pos.castling = pos.castling or BLACK_QUEENSIDE
                        else -> throw IllegalArgumentException("Invalid castling field")
                    }
                }
            }
            pos.epSquare = if (parts[3] == "-") null else squareFromName(parts[3]) ?: throw IllegalArgumentException("Invalid en passant square")
            pos.halfmoveClock = parts.getOrNull(4)?.toIntOrNull() ?: 0
            pos.fullmoveNumber = parts.getOrNull(5)?.toIntOrNull() ?: 1
            // Ensure kings are not adjacent and side not to move is not in check.
            require(!pos.isInCheck(pos.turn.opposite())) { "Side not to move is in check" }
            return pos
        }

        fun isValidFen(fen: String): Boolean = try {
            val pos = fromFen(fen)
            val w = pos.kingSquare(Color.WHITE)
            val b = pos.kingSquare(Color.BLACK)
            Math.abs(fileOf(w) - fileOf(b)) > 1 || Math.abs(rankOf(w) - rankOf(b)) > 1
        } catch (_: Exception) { false }
    }
}
