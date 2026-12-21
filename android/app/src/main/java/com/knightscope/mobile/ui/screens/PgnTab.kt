package com.knightscope.mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knightscope.mobile.ui.components.InlineError
import com.knightscope.mobile.ui.components.KCard
import com.knightscope.mobile.ui.components.Pill
import com.knightscope.mobile.ui.components.PrimaryButton
import com.knightscope.mobile.ui.components.SecondaryButton
import com.knightscope.mobile.ui.components.TagLine
import com.knightscope.mobile.viewmodel.PgnImportViewModel
import com.knightscope.mobile.viewmodel.knightViewModel

@Composable
fun PgnTab(onOpenGame: (String) -> Unit) {
    val vm: PgnImportViewModel = knightViewModel { PgnImportViewModel(it) }
    val state by vm.state.collectAsStateWithLifecycle()
    val clipboard = LocalClipboardManager.current

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 110.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            KCard(contentPadding = 14.dp) {
                Column {
                    TagLine("PASTE PGN")
                    Spacer(Modifier.height(4.dp))
                    Text("Drop in one game or a whole tournament file.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        item {
            OutlinedTextField(
                value = state.text,
                onValueChange = vm::updateText,
                modifier = Modifier.fillMaxWidth(),
                minLines = 7,
                maxLines = 12,
                placeholder = { Text("1. e4 e5 2. Nf3 Nc6 3. Bb5 …", fontFamily = FontFamily.Monospace) },
                textStyle = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                shape = RoundedCornerShape(18.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline
                )
            )
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                SecondaryButton(
                    text = "Paste",
                    onClick = { clipboard.getText()?.text?.let { vm.updateText(it) } },
                    modifier = Modifier.weight(1f)
                )
                SecondaryButton(
                    text = "Try a sample",
                    onClick = vm::loadSample,
                    modifier = Modifier.weight(1f)
                )
            }
        }
        item {
            PrimaryButton(
                text = if (state.loading) "Parsing PGN…" else "Parse PGN",
                onClick = vm::parse,
                enabled = !state.loading,
                modifier = Modifier.fillMaxWidth(),
                icon = null
            )
        }
        if (state.loading) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
        state.message?.let { message ->
            item {
                KCard(color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f), borderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f), contentPadding = 12.dp) {
                    Text(message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }
        }
        if (state.errors.isNotEmpty()) {
            items(state.errors.size) { index ->
                InlineError(state.errors[index])
            }
        }
        if (state.parsed.isNotEmpty()) {
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Ready to import", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
                        Text("${state.parsed.size} game${if (state.parsed.size == 1) "" else "s"} parsed locally", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (state.parsed.size > 1) {
                        Pill(text = "Import all", selected = true, onClick = { vm.saveAll { saved -> onOpenGame(saved.id) } })
                    }
                }
            }
            itemsIndexed(state.parsed, key = { index, game -> "${game.id}-$index" }) { _, game ->
                KCard(contentPadding = 14.dp) {
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                "${game.white.ifBlank { "White" }} vs ${game.black.ifBlank { "Black" }}",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            Pill(text = game.resultText(), background = MaterialTheme.colorScheme.surfaceVariant, foreground = MaterialTheme.colorScheme.onSurface)
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            listOfNotNull(
                                "${game.moves.size} moves",
                                game.opening.takeIf { it.isNotBlank() } ?: game.eco.takeIf { it.isNotBlank() },
                                game.displayDate().takeIf { it.isNotBlank() }
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            game.sanMoves.take(16).joinToString(" ") + if (game.sanMoves.size > 16) " …" else "",
                            style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                        Spacer(Modifier.height(10.dp))
                        PrimaryButton(
                            text = "Import & open",
                            onClick = { vm.saveGame(game) { saved -> onOpenGame(saved.id) } },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }
        }
    }
}
