import KitchnCore
import SwiftUI

/// Pannes, réparations et entretiens d'un équipement. Une ligne retirée reste visible, avec son motif.
struct EquipmentHistoryView: View {
  private let canDeclare: Bool
  @State private var screen: EquipmentHistoryScreen
  @State private var isDeclaring = false
  /// Ligne à retirer
  @State private var withdrawn: HistoryEntry?
  @State private var isWithdrawing = false
  @State private var reason = ""

  init(session: AppSession, equipment: EquipmentRecord) {
    canDeclare = equipment.canUpdate
    _screen = State(
      initialValue: EquipmentHistoryScreen(session: session, equipmentID: equipment.id))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Historique")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .primaryAction) {
          if canDeclare {
            Button("Ajouter une ligne", systemImage: "plus") {
              screen.clearError()
              isDeclaring = true
            }
          }
        }
      }
      .task { await screen.refresh() }
      .sheet(isPresented: $isDeclaring) { HistoryEntryForm(screen: screen) }
      .alert("Retirer cette ligne ?", isPresented: $isWithdrawing, presenting: withdrawn) { entry in
        TextField("Motif", text: $reason)
        Button("Retirer", role: .destructive) {
          let reason = reason
          Task { _ = await screen.withdraw(entry, reason: reason) }
        }
        Button("Garder", role: .cancel) {}
      } message: { _ in
        Text("Elle restera visible, barrée, avec votre motif.")
      }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    case .loaded(let content) where content.entries.isEmpty:
      ContentUnavailableView {
        Label("Aucune ligne", systemImage: "clock.arrow.circlepath")
      } description: {
        Text("Les interventions faites avec l'application s'y ajoutent seules.")
      } actions: {
        if canDeclare {
          Button("Déclarer une panne ou un entretien") {
            screen.clearError()
            isDeclaring = true
          }
          .frame(minHeight: 44)
        }
      }
    case .loaded(let content):
      List {
        if let error = screen.error, !isDeclaring { Section { FormError(message: error) } }
        Section {
          ForEach(content.entries) { row($0) }
          if content.hasMore {
            ProgressView()
              .accessibilityLabel("Chargement de la suite")
              .frame(maxWidth: .infinity)
              .task(id: content.entries.count) { await screen.loadMore() }
          }
        }
      }
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    }
  }

  private func row(_ entry: HistoryEntry) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      VStack(alignment: .leading, spacing: 4) {
        Text(entry.title)
          .font(.headline)
        Text(entry.detail)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
        Text(entry.description)
        if let parts = entry.replacedParts { Text("Pièces : \(parts)") }
      }
      .strikethrough(entry.isWithdrawn)
      .foregroundStyle(entry.isWithdrawn ? Color(.inkMuted) : Color(.ink))
      if let withdrawal = entry.withdrawal {
        Text(withdrawal)
          .font(.subheadline)
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
    .swipeActions {
      if entry.canWithdraw { withdrawButton(entry) }
    }
    .contextMenu {
      if entry.canWithdraw { withdrawButton(entry) }
    }
  }

  private func withdrawButton(_ entry: HistoryEntry) -> some View {
    Button("Retirer", systemImage: "trash", role: .destructive) {
      reason = ""
      withdrawn = entry
      isWithdrawing = true
    }
    .disabled(screen.isChanging)
  }
}

/// Ce qui s'est passé avant l'application, ou en dehors d'elle. Présenté en feuille.
private struct HistoryEntryForm: View {
  let screen: EquipmentHistoryScreen
  @State private var kind = HistoryEntry.Kind.breakdown
  @State private var isDateKnown = true
  @State private var date = Date.current
  @State private var description = ""
  @State private var parts = ""
  @FocusState private var isWriting: Bool
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section {
          Picker("Type", selection: $kind) {
            ForEach(HistoryEntry.Kind.allCases, id: \.self) { Text($0.label) }
          }
          Toggle("Je connais la date", isOn: $isDateKnown)
            .tint(Color.accentColor)
          if isDateKnown {
            DatePicker("Date", selection: $date, in: ...Date.current, displayedComponents: .date)
          }
        }
        Section {
          LabeledField("Ce qui s'est passé") {
            TextField("Ne refroidissait plus", text: $description, axis: .vertical)
              .lineLimit(3...8)
              .focused($isWriting)
              .accessibilityIdentifier("history-description")
          }
          LabeledField("Pièces remplacées, facultatif") {
            TextField("Thermostat, joint de porte", text: $parts)
          }
        }
        Section {
          if let error = screen.error { FormError(message: error) }
          PrimaryButton("Ajouter à l'historique", isRunning: screen.isChanging) {
            isWriting = false
            let saved = await screen.declare(
              kind, on: isDateKnown ? date : nil, description: description, replacedParts: parts)
            if saved { dismiss() }
          }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
        }
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Nouvelle ligne")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(screen.isChanging)
        }
        // Dans un texte à plusieurs lignes, la touche Retour va à la ligne
        ToolbarItemGroup(placement: .keyboard) {
          if isWriting {
            Spacer()
            Button("OK") { isWriting = false }
          }
        }
      }
    }
    .interactiveDismissDisabled(screen.isChanging)
  }
}
