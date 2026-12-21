package com.knightscope.mobile

import android.app.Application
import com.knightscope.mobile.data.repo.AppContainer

class KnightScopeApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
    }
}
