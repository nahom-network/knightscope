package com.knightscope.mobile.viewmodel

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.knightscope.mobile.KnightScopeApp
import com.knightscope.mobile.data.repo.AppContainer

@Composable
inline fun <reified T : ViewModel> knightViewModel(
    key: String? = null,
    noinline create: (AppContainer) -> T
): T {
    val app = LocalContext.current.applicationContext as KnightScopeApp
    return viewModel(
        key = key,
        factory = viewModelFactory {
            initializer { create(app.container) }
        }
    )
}
