package com.knightscope.mobile.data.repo

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.knightscope.mobile.chess.AnalysisPreset
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "knightscope_settings")

data class AppSettings(
    val theme: String = "dark", // dark, light, system
    val analysisPreset: AnalysisPreset = AnalysisPreset.NORMAL,
    val boardTheme: String = "aurora",
    val soundEnabled: Boolean = true,
    val coachVoice: Boolean = true,
    val lastUsername: String = "",
    val autoAnalyzeOnImport: Boolean = false
)

class SettingsStore(private val context: Context) {
    private val themeKey = stringPreferencesKey("theme")
    private val presetKey = stringPreferencesKey("analysis_preset")
    private val boardKey = stringPreferencesKey("board_theme")
    private val soundKey = booleanPreferencesKey("sound_enabled")
    private val voiceKey = booleanPreferencesKey("coach_voice")
    private val usernameKey = stringPreferencesKey("last_username")
    private val autoAnalyzeKey = booleanPreferencesKey("auto_analyze_on_import")

    val settings: Flow<AppSettings> = context.dataStore.data.map { prefs ->
        AppSettings(
            theme = prefs[themeKey] ?: "dark",
            analysisPreset = AnalysisPreset.fromKey(prefs[presetKey]),
            boardTheme = prefs[boardKey] ?: "aurora",
            soundEnabled = prefs[soundKey] ?: true,
            coachVoice = prefs[voiceKey] ?: true,
            lastUsername = prefs[usernameKey] ?: "",
            autoAnalyzeOnImport = prefs[autoAnalyzeKey] ?: false
        )
    }

    suspend fun setTheme(value: String) = context.dataStore.edit { it[themeKey] = value }
    suspend fun setPreset(value: AnalysisPreset) = context.dataStore.edit { it[presetKey] = value.key }
    suspend fun setBoardTheme(value: String) = context.dataStore.edit { it[boardKey] = value }
    suspend fun setSoundEnabled(value: Boolean) = context.dataStore.edit { it[soundKey] = value }
    suspend fun setCoachVoice(value: Boolean) = context.dataStore.edit { it[voiceKey] = value }
    suspend fun setLastUsername(value: String) = context.dataStore.edit { it[usernameKey] = value }
    suspend fun setAutoAnalyze(value: Boolean) = context.dataStore.edit { it[autoAnalyzeKey] = value }
    suspend fun reset() = context.dataStore.edit { it.clear() }
}
