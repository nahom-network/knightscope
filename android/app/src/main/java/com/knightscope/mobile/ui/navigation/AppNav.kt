package com.knightscope.mobile.ui.navigation

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudDownload
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold

import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.knightscope.mobile.KnightScopeApp
import com.knightscope.mobile.data.repo.AppSettings
import com.knightscope.mobile.ui.screens.AnalysisScreen
import com.knightscope.mobile.ui.screens.CoachScreen
import com.knightscope.mobile.ui.screens.HomeScreen
import com.knightscope.mobile.ui.screens.ImportScreen
import com.knightscope.mobile.ui.screens.LibraryScreen
import com.knightscope.mobile.ui.screens.PracticeScreen
import com.knightscope.mobile.ui.screens.ReviewScreen
import com.knightscope.mobile.ui.screens.SettingsScreen
import com.knightscope.mobile.ui.theme.KnightScopeTheme

private data class BottomDestination(
    val key: String,
    val label: String,
    val icon: ImageVector,
    val route: String
)

private val bottomDestinations = listOf(
    BottomDestination("home", "Home", Icons.Default.Home, "home"),
    BottomDestination("import", "Import", Icons.Default.CloudDownload, "import?tab=chesscom"),
    BottomDestination("coach", "Coach", Icons.Default.SportsEsports, "coach"),
    BottomDestination("library", "Library", Icons.Default.MenuBook, "library"),
    BottomDestination("settings", "More", Icons.Default.Settings, "settings")
)

@Composable
fun KnightScopeRoot() {
    val context = LocalContext.current
    val container = remember(context) { (context.applicationContext as KnightScopeApp).container }
    val settings by container.settings.settings.collectAsStateWithLifecycle(initialValue = AppSettings())

    KnightScopeTheme(themePreference = settings.theme) {
        val navController = rememberNavController()
        val backStack by navController.currentBackStackEntryAsState()
        val route = backStack?.destination?.route ?: "home"
        val topLevel = route == "home" || route.startsWith("import") || route == "coach" || route == "library" || route == "settings"

        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            bottomBar = {
                if (topLevel) {
                    KnightBottomBar(
                        currentRoute = route,
                        onNavigate = { target ->
                            navController.navigate(target) {
                                popUpTo("home") { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        }
                    )
                }
            }
        ) { padding ->
            NavHost(
                navController = navController,
                startDestination = "home",
                modifier = Modifier.padding(padding)
            ) {
                composable("home") {
                    HomeScreen(
                        onOpenImport = { tab -> navController.navigate("import?tab=$tab") },
                        onOpenRoute = { target -> navController.navigate(target) }
                    )
                }
                composable(
                    route = "import?tab={tab}",
                    arguments = listOf(navArgument("tab") { type = NavType.StringType; defaultValue = "chesscom" })
                ) { entry ->
                    val tab = entry.arguments?.getString("tab") ?: "chesscom"
                    ImportScreen(
                        initialTab = tab,
                        onOpenGame = { id, autostart ->
                            navController.navigate("analysis/$id?autostart=$autostart")
                        }
                    )
                }
                composable("coach") {
                    CoachScreen(
                        onBack = { navController.popBackStack() },
                        onOpenGame = { id -> navController.navigate("analysis/$id?autostart=false") }
                    )
                }
                composable("library") {
                    LibraryScreen(
                        onOpenAnalysis = { id -> navController.navigate("analysis/$id?autostart=false") },
                        onOpenImport = { navController.navigate("import?tab=chesscom") }
                    )
                }
                composable("settings") {
                    SettingsScreen()
                }
                composable(
                    route = "analysis/{gameId}?autostart={autostart}",
                    arguments = listOf(
                        navArgument("gameId") { type = NavType.StringType },
                        navArgument("autostart") { type = NavType.BoolType; defaultValue = false }
                    )
                ) { entry ->
                    val gameId = entry.arguments?.getString("gameId").orEmpty()
                    val autostart = entry.arguments?.getBoolean("autostart") ?: false
                    AnalysisScreen(
                        gameId = gameId,
                        autostart = autostart,
                        onBack = { navController.popBackStack() },
                        onOpenReview = { navController.navigate("review/$gameId") },
                        onOpenPractice = { navController.navigate("practice/$gameId") }
                    )
                }
                composable(
                    route = "review/{gameId}",
                    arguments = listOf(navArgument("gameId") { type = NavType.StringType })
                ) { entry ->
                    val gameId = entry.arguments?.getString("gameId").orEmpty()
                    ReviewScreen(
                        gameId = gameId,
                        onBack = { navController.popBackStack() },
                        onOpenPractice = { navController.navigate("practice/$gameId") }
                    )
                }
                composable(
                    route = "practice/{gameId}",
                    arguments = listOf(navArgument("gameId") { type = NavType.StringType })
                ) { entry ->
                    val gameId = entry.arguments?.getString("gameId").orEmpty()
                    PracticeScreen(
                        gameId = gameId,
                        onBack = { navController.popBackStack() }
                    )
                }
            }
        }
    }
}

@Composable
private fun KnightBottomBar(
    currentRoute: String,
    onNavigate: (String) -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 14.dp, vertical = 8.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(26.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            tonalElevation = 6.dp,
            shadowElevation = 10.dp
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically
            ) {
                bottomDestinations.forEach { dest ->
                    val selected = when (dest.key) {
                        "import" -> currentRoute.startsWith("import")
                        else -> currentRoute == dest.key
                    }
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(18.dp))
                            .clickable { onNavigate(dest.route) }
                            .padding(vertical = 4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                dest.icon,
                                contentDescription = dest.label,
                                tint = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(19.dp)
                            )
                        }
                        Spacer(Modifier.height(3.dp))
                        Text(
                            dest.label,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1
                        )
                    }
                }
            }
        }
    }
}
