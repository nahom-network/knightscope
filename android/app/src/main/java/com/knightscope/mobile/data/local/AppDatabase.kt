package com.knightscope.mobile.data.local

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import android.content.Context
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "games")
data class GameEntity(
    @PrimaryKey val id: String,
    val source: String,
    val white: String,
    val black: String,
    val result: String,
    val playedAt: Long,
    val createdAt: Long,
    val updatedAt: Long,
    val playerColor: String,
    val timeClass: String,
    val opening: String,
    val eco: String,
    val sourceUsername: String,
    val reviewed: Boolean,
    val payload: String
)

@Entity(tableName = "analyses")
data class AnalysisEntity(
    @PrimaryKey val gameId: String,
    val status: String,
    val progress: Double,
    val preset: String,
    val updatedAt: Long,
    val payload: String
)

@Entity(tableName = "practice")
data class PracticeEntity(
    @PrimaryKey val gameId: String,
    val attempts: Int,
    val updatedAt: Long,
    val payload: String
)

@Entity(tableName = "chesscom_cache")
data class ChessComCacheEntity(
    @PrimaryKey val key: String,
    val payload: String,
    val updatedAt: Long
)

@Dao
interface GameDao {
    @Query("SELECT * FROM games ORDER BY updatedAt DESC")
    fun observeAll(): Flow<List<GameEntity>>

    @Query("SELECT * FROM games WHERE id = :id")
    suspend fun getById(id: String): GameEntity?

    @Query("SELECT * FROM games ORDER BY updatedAt DESC")
    suspend fun getAll(): List<GameEntity>

    @Upsert
    suspend fun upsert(entity: GameEntity)

    @Upsert
    suspend fun upsertAll(entities: List<GameEntity>)

    @Query("UPDATE games SET reviewed = :reviewed, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setReviewed(id: String, reviewed: Boolean, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM games WHERE id = :id")
    suspend fun delete(id: String)

    @Query("DELETE FROM games")
    suspend fun clear()
}

@Dao
interface AnalysisDao {
    @Query("SELECT * FROM analyses WHERE gameId = :gameId")
    fun observe(gameId: String): Flow<AnalysisEntity?>

    @Query("SELECT * FROM analyses WHERE gameId = :gameId")
    suspend fun get(gameId: String): AnalysisEntity?

    @Query("SELECT * FROM analyses")
    suspend fun getAll(): List<AnalysisEntity>

    @Upsert
    suspend fun upsert(entity: AnalysisEntity)

    @Query("DELETE FROM analyses WHERE gameId = :gameId")
    suspend fun delete(gameId: String)

    @Query("DELETE FROM analyses")
    suspend fun clear()
}

@Dao
interface PracticeDao {
    @Query("SELECT * FROM practice WHERE gameId = :gameId")
    fun observe(gameId: String): Flow<PracticeEntity?>

    @Query("SELECT * FROM practice WHERE gameId = :gameId")
    suspend fun get(gameId: String): PracticeEntity?

    @Upsert
    suspend fun upsert(entity: PracticeEntity)

    @Query("DELETE FROM practice WHERE gameId = :gameId")
    suspend fun delete(gameId: String)

    @Query("DELETE FROM practice")
    suspend fun clear()
}

@Dao
interface ChessComCacheDao {
    @Query("SELECT * FROM chesscom_cache WHERE key = :key")
    suspend fun get(key: String): ChessComCacheEntity?

    @Upsert
    suspend fun upsert(entity: ChessComCacheEntity)

    @Query("DELETE FROM chesscom_cache")
    suspend fun clear()
}

@Database(
    entities = [GameEntity::class, AnalysisEntity::class, PracticeEntity::class, ChessComCacheEntity::class],
    version = 1,
    exportSchema = false
)
abstract class KnightScopeDatabase : RoomDatabase() {
    abstract fun gameDao(): GameDao
    abstract fun analysisDao(): AnalysisDao
    abstract fun practiceDao(): PracticeDao
    abstract fun chessComCacheDao(): ChessComCacheDao

    companion object {
        @Volatile
        private var instance: KnightScopeDatabase? = null
        fun get(context: Context): KnightScopeDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    KnightScopeDatabase::class.java,
                    "knightscope_mobile.db"
                ).fallbackToDestructiveMigration().build().also { instance = it }
            }
        }
    }
}
