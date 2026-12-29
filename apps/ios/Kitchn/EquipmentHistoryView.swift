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
      LoadingScreen()
    case .failed(let message):
      FailureScreen(message: message) { await screen.refresh() }
    case .loaded(let content) where content.entries.isEmpty:
      Screen {
        EmptyState(
          "Aucune ligne", icon: "clock.arrow.circlepath",
          message: "Les interventions faites avec l'application s'y ajoutent seules."
        ) {
          if canDeclare {
            Button("Déclarer une panne ou un entretien") {
              screen.clearError()
              isDeclaring = true
            }
          }
        }
      }
    case .loaded(let content):
      Screen {
        if let error = screen.error, !isDeclaring { Section { FormError(message: error) } }
        Section {
          ForEach(content.entries) { entry in
            row(entry)
              .ruled()
          }
          if content.hasMore {
            ProgressView()
              .accessibilityLabel("Chargement de la suite")
              .frame(maxWidth: .infinity)
              .task(id: content.entries.count) { await screen.loadMore() }
          }
        }
      }
      .refreshable { await screen.refresh() }
    }
  }

  private func row(_ entry: HistoryEntry) -> some View {
    HStack(alignment: .top, spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        VStack(alignment: .leading, spacing: 4) {
          Text(entry.title)
            .font(.cardTitle)
          Text(entry.detail)
            .font(.meta)
            .foregroundStyle(Color(.inkMuted))
          Text(entry.description)
          if let parts = entry.replacedParts { Text("Pièces : \(parts)") }
        }
        .strikethrough(entry.isWithdrawn)
        .foregroundStyle(entry.isWithdrawn ? Color(.inkMuted) : Color(.ink))
        if let withdrawal = entry.withdrawal {
          Text(withdrawal)
            .font(.meta)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
      if entry.canWithdraw {
        Menu {
          withdrawButton(entry)
        } label: {
          Image(systemName: "ellipsis")
            .foregroundStyle(Color(.ink))
            .frame(width: 44, height: 44)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Actions sur cette ligne")
      }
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
      Screen {
        Section {
          MenuField("Type", current: kind.label, selection: $kind) {
            ForEach(HistoryEntry.Kind.allCases, id: \.self) { Text($0.label) }
          }
          Toggle("Je connais la date", isOn: $isDateKnown)
          if isDateKnown {
            DatePicker("Date", selection: $date, in: ...Date.current, displayedComponents: .date)
              .fieldBox()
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
          .bare()
        }
      }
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
