package com.knightscope.mobile.ui.theme

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat

private val Ink = Color(0xFF07110F)
private val NightSurface = Color(0xFF0E1B17)
private val NightSurfaceHigh = Color(0xFF172A24)
private val NightOutline = Color(0xFF2A423A)
private val Lime = Color(0xFFC7F36B)
private val LimeInk = Color(0xFF10210B)
private val Sky = Color(0xFF6FD6FF)
private val Coral = Color(0xFFFF8B6B)
private val Bone = Color(0xFFF2F6ED)
private val Muted = Color(0xFFA3B8AE)

private val PaperBg = Color(0xFFF6F2E8)
private val PaperSurface = Color(0xFFFFFDF8)
private val PaperSurfaceHigh = Color(0xFFECE6D8)
private val PaperOutline = Color(0xFFC9C1AF)
private val Forest = Color(0xFF1F6B4A)
private val PaperInk = Color(0xFF17201C)
private val PaperMuted = Color(0xFF5D6B63)

private val DarkColors = darkColorScheme(
    primary = Lime,
    onPrimary = LimeInk,
    primaryContainer = Color(0xFF28401A),
    onPrimaryContainer = Color(0xFFD9F99D),
    secondary = Sky,
    onSecondary = Color(0xFF032231),
    secondaryContainer = Color(0xFF123542),
    onSecondaryContainer = Color(0xFFBFEAFF),
    tertiary = Coral,
    onTertiary = Color(0xFF341006),
    tertiaryContainer = Color(0xFF44201A),
    onTertiaryContainer = Color(0xFFFFDAD0),
    background = Ink,
    onBackground = Bone,
    surface = NightSurface,
    onSurface = Bone,
    surfaceVariant = NightSurfaceHigh,
    onSurfaceVariant = Muted,
    outline = NightOutline,
    outlineVariant = Color(0xFF1C2E28),
    error = Color(0xFFFF6B6B),
    onError = Color(0xFF360000),
    errorContainer = Color(0xFF4B1818),
    onErrorContainer = Color(0xFFFFDAD6)
)

private val LightColors = lightColorScheme(
    primary = Forest,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD6F0E0),
    onPrimaryContainer = Color(0xFF0B2E1E),
    secondary = Color(0xFF236A8C),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFD7EEF9),
    onSecondaryContainer = Color(0xFF082635),
    tertiary = Color(0xFFC45A36),
    onTertiary = Color.White,
    tertiaryContainer = Color(0xFFFBE0D4),
    onTertiaryContainer = Color(0xFF3F1708),
    background = PaperBg,
    onBackground = PaperInk,
    surface = PaperSurface,
    onSurface = PaperInk,
    surfaceVariant = PaperSurfaceHigh,
    onSurfaceVariant = PaperMuted,
    outline = PaperOutline,
    outlineVariant = Color(0xFFDDD5C5),
    error = Color(0xFFB3261E),
    onError = Color.White,
    errorContainer = Color(0xFFF9DEDC),
    onErrorContainer = Color(0xFF410E0B)
)

object KnightFonts {
    val display = FontFamily.SansSerif
    val body = FontFamily.SansSerif
    val mono = FontFamily.Monospace
}

private val KnightTypography = Typography(
    displayLarge = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Black, fontSize = 44.sp, lineHeight = 46.sp, letterSpacing = (-1.2).sp),
    displayMedium = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.ExtraBold, fontSize = 34.sp, lineHeight = 38.sp, letterSpacing = (-0.8).sp),
    displaySmall = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.ExtraBold, fontSize = 28.sp, lineHeight = 32.sp, letterSpacing = (-0.5).sp),
    headlineLarge = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 31.sp),
    headlineMedium = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Bold, fontSize = 22.sp, lineHeight = 27.sp),
    headlineSmall = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Bold, fontSize = 19.sp, lineHeight = 24.sp),
    titleLarge = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Bold, fontSize = 18.sp, lineHeight = 23.sp),
    titleMedium = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 20.sp),
    titleSmall = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 17.sp),
    bodyLarge = TextStyle(fontFamily = KnightFonts.body, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
    bodyMedium = TextStyle(fontFamily = KnightFonts.body, fontWeight = FontWeight.Normal, fontSize = 13.5.sp, lineHeight = 19.sp),
    bodySmall = TextStyle(fontFamily = KnightFonts.body, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 16.sp),
    labelLarge = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 18.sp, letterSpacing = 0.1.sp),
    labelMedium = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 15.sp, letterSpacing = 0.2.sp),
    labelSmall = TextStyle(fontFamily = KnightFonts.display, fontWeight = FontWeight.SemiBold, fontSize = 10.5.sp, lineHeight = 13.sp, letterSpacing = 0.5.sp)
)

data class BoardPalette(
    val id: String,
    val label: String,
    val light: Color,
    val dark: Color,
    val accent: Color,
    val select: Color,
    val check: Color,
    val whitePiece: Color,
    val blackPiece: Color,
    val whitePieceShadow: Color,
    val blackPieceShadow: Color
)

object BoardPalettes {
    val Aurora = BoardPalette(
        id = "aurora", label = "Aurora",
        light = Color(0xFFD5E6CF), dark = Color(0xFF3F6C58),
        accent = Color(0xFFC7F36B), select = Color(0xFFF5D66B), check = Color(0xFFFF6B6B),
        whitePiece = Color(0xFFFFFDF4), blackPiece = Color(0xFF10201A),
        whitePieceShadow = Color(0xB3000000), blackPieceShadow = Color(0x66FFFFFF)
    )
    val Midnight = BoardPalette(
        id = "midnight", label = "Midnight",
        light = Color(0xFF8FA3BC), dark = Color(0xFF2E405E),
        accent = Color(0xFF6FD6FF), select = Color(0xFFFFD166), check = Color(0xFFFF6B6B),
        whitePiece = Color(0xFFF8FBFF), blackPiece = Color(0xFF0A1220),
        whitePieceShadow = Color(0xB3000000), blackPieceShadow = Color(0x66FFFFFF)
    )
    val Paper = BoardPalette(
        id = "paper", label = "Walnut",
        light = Color(0xFFF0D9B5), dark = Color(0xFFB58863),
        accent = Color(0xFF1F6B4A), select = Color(0xFFF1C453), check = Color(0xFFC7362F),
        whitePiece = Color(0xFFFFFCF4), blackPiece = Color(0xFF2B1B12),
        whitePieceShadow = Color(0x99000000), blackPieceShadow = Color(0x55FFFFFF)
    )
    val Coral = BoardPalette(
        id = "coral", label = "Terracotta",
        light = Color(0xFFF3D9C9), dark = Color(0xFFA7553F),
        accent = Color(0xFFFF8B6B), select = Color(0xFFFFD166), check = Color(0xFFD7263D),
        whitePiece = Color(0xFFFFFBF5), blackPiece = Color(0xFF2A130D),
        whitePieceShadow = Color(0x99000000), blackPieceShadow = Color(0x55FFFFFF)
    )
    val all = listOf(Aurora, Midnight, Paper, Coral)
    fun byId(id: String?): BoardPalette = all.firstOrNull { it.id == id } ?: Aurora
}

@Composable
fun KnightScopeTheme(
    themePreference: String = "dark",
    content: @Composable () -> Unit
) {
    val dark = when (themePreference) {
        "light" -> false
        "dark" -> true
        else -> isSystemInDarkTheme()
    }
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val activity = view.context.findActivity()
            val window = activity?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).apply {
                isAppearanceLightStatusBars = !dark
                isAppearanceLightNavigationBars = !dark
            }
        }
    }
    MaterialTheme(
        colorScheme = if (dark) DarkColors else LightColors,
        typography = KnightTypography,
        content = content
    )
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
