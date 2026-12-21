package com.knightscope.mobile.ui

import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.knightscope.mobile.KnightScopeApp
import com.knightscope.mobile.data.repo.AppSettings

@Composable
fun rememberAppSettings(): AppSettings {
    val context = LocalContext.current
    val container = remember(context) { (context.applicationContext as KnightScopeApp).container }
    val settings by container.settings.settings.collectAsState(initial = AppSettings())
    return settings
}

fun shareText(context: Context, title: String, text: String) {
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, title)
        putExtra(Intent.EXTRA_TEXT, text)
    }
    context.startActivity(Intent.createChooser(send, title))
}

/** Tiny local move cue using Android's ToneGenerator; no audio assets or network needed. */
@Composable
fun MoveSoundEffect(fen: String, enabled: Boolean) {
    val tone = remember { runCatching { ToneGenerator(AudioManager.STREAM_MUSIC, 24) }.getOrNull() }
    val previous = remember { mutableStateOf<String?>(null) }
    val lastPlayed = remember { longArrayOf(0L) }
    DisposableEffect(Unit) {
        onDispose { runCatching { tone?.release() } }
    }
    LaunchedEffect(fen, enabled) {
        val prev = previous.value
        previous.value = fen
        if (enabled && prev != null && prev != fen) {
            val now = SystemClock.elapsedRealtime()
            if (now - lastPlayed[0] > 80L) {
                lastPlayed[0] = now
                runCatching { tone?.startTone(ToneGenerator.TONE_PROP_BEEP2, 36) }
            }
        }
    }
}
