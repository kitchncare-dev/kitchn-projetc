import KitchnCore
import SwiftUI

/// Devis du technicien et réponse de la personne. Présenté en feuille au-dessus du suivi, dont il partage l'état.
struct QuoteView: View {
  /// Réponse à confirmer : chacune engage un prix ou prévient le technicien.
  private enum Confirmation {
    case accept, schedule, refuse
    case choose(Quote.Slot)
  }

  let screen: RequestScreen
  @State private var confirmation = Confirmation.accept
  @State private var isConfirming = false
  @State private var reason = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Group {
        if case .loaded(let tracking, let warning) = screen.state, let quote = tracking.quote {
          List {
            if let warning { WarningRow(message: warning) }
            heading(quote)
            QuotePrices(quote: quote)
            if let note = quote.note {
              Section("Note du technicien") { Text(note) }
            }
            answers(quote)
          }
          .scrollContentBackground(.hidden)
          .refreshable { await screen.refresh() }
          .alert(title(quote), isPresented: $isConfirming) {
            buttons(quote)
          } message: {
            Text(message(quote))
          }
        } else {
          ContentUnavailableView("Devis indisponible", systemImage: "doc.text")
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Devis")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
        }
      }
    }
  }

  private func heading(_ quote: Quote) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(quote.title)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        if let slot = quote.slot {
          Label(slot, systemImage: "clock")
            .fontWeight(.medium)
        }
        if let explanation = quote.explanation {
          Text(explanation)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      .padding(.vertical, 4)
    }
  }

  // MARK: Réponse

  @ViewBuilder private func answers(_ quote: Quote) -> some View {
    if !quote.slots.isEmpty {
      Section("Créneaux du technicien") {
        ForEach(quote.slots) { slot in
          Button {
            confirm(.choose(slot))
          } label: {
            LabeledContent {
              Text("Choisir")
                .foregroundStyle(Color.accentColor)
            } label: {
              Text(slot.label)
                .foregroundStyle(Color(.ink))
            }
            .frame(minHeight: 44)
          }
        }
      }
      .disabled(screen.isDeciding)
    }
    Section {
      if let error = screen.decisionError { FormError(message: error) }
      if quote.allows(.accept) {
        PrimaryButton(
          "Réparer maintenant", icon: "wrench.and.screwdriver", isRunning: screen.isDeciding
        ) { confirm(.accept) }
      }
      if quote.allows(.schedule) {
        if quote.allows(.accept) {
          secondaryButton("Planifier la réparation", icon: "clock") { confirm(.schedule) }
        } else {
          PrimaryButton(
            "Planifier la réparation", icon: "clock", isRunning: screen.isDeciding
          ) {
            confirm(.schedule)
          }
        }
      }
      if quote.allows(.proposeSlot) {
        NavigationLink {
          SlotProposalView(screen: screen, quoteID: quote.id)
        } label: {
          Label(
            quote.hasProposedSlot ? "Changer mon créneau" : "Proposer un créneau",
            systemImage: "calendar.badge.plus")
        }
        .disabled(screen.isDeciding)
      }
      if quote.allows(.refuse) {
        Button("Refuser le devis", role: .destructive) { confirm(.refuse) }
          .frame(maxWidth: .infinity, minHeight: 44)
          .listRowSeparator(.hidden)
          .disabled(screen.isDeciding)
      }
    }
  }

  private func secondaryButton(
    _ title: String, icon: String, action: @escaping @MainActor () -> Void
  ) -> some View {
    Button(title, systemImage: icon, action: action)
      .frame(maxWidth: .infinity, minHeight: 44)
      // Le filet commencerait au milieu de la ligne, sous le texte centré
      .listRowSeparator(.hidden)
      .disabled(screen.isDeciding)
  }

  // MARK: Confirmation

  private func confirm(_ confirmation: Confirmation) {
    self.confirmation = confirmation
    isConfirming = true
  }

  private func title(_ quote: Quote) -> String {
    switch confirmation {
    case .accept: "Réparer maintenant pour \(quote.immediateTotal) TTC ?"
    case .schedule: "Planifier la réparation ?"
    case .choose: "Choisir ce créneau ?"
    case .refuse: "Refuser le devis ?"
    }
  }

  private func message(_ quote: Quote) -> String {
    switch confirmation {
    case .accept: "Déplacement compris."
    case .schedule: "Le déplacement de ce jour est facturé à part : \(quote.travelFee)."
    case .choose(let slot): "\(slot.label). Le technicien est prévenu."
    case .refuse: "Le déplacement reste dû : \(quote.travelFee)."
    }
  }

  @ViewBuilder private func buttons(_ quote: Quote) -> some View {
    switch confirmation {
    case .accept: Button("Confirmer") { send(.accept, quote) }
    case .schedule: Button("Confirmer") { send(.schedule, quote) }
    case .choose(let slot): Button("Confirmer") { send(.choose(slotID: slot.id), quote) }
    case .refuse:
      TextField("Motif (facultatif)", text: $reason)
      Button("Refuser", role: .destructive) { send(.refuse(reason: reason), quote) }
    }
    Button("Retour", role: .cancel) {}
  }

  private func send(_ decision: QuoteDecision, _ quote: Quote) {
    Task { await screen.decide(.quote(id: quote.id, decision)) }
  }
}

/// Lignes et totaux d'un devis, tels que l'API les a calculés.
struct QuotePrices: View {
  let quote: Quote

  var body: some View {
    Section("Réparation") {
      ForEach(quote.lines) { line in
        LabeledContent {
          Text(line.price)
        } label: {
          Text(line.label)
          if let detail = line.detail { Text(detail) }
        }
      }
    }
    Section("Total") {
      ForEach(quote.totals) { LabeledContent($0.label, value: $0.price) }
      if quote.showsImmediateTotal {
        LabeledContent("Réparation immédiate") {
          Text(quote.immediateTotal)
            .foregroundStyle(Color(.ink))
        }
        .fontWeight(.semibold)
      }
    }
  }
}

/// Créneau proposé au technicien : il remplace le précédent.
private struct SlotProposalView: View {
  let screen: RequestScreen
  let quoteID: String
  @State private var proposal = SlotProposal(now: .current)
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    Form {
      Section {
        DatePicker("À partir de", selection: $proposal.start, in: proposal.range)
          // L'établissement est en Île-de-France, où que soit le téléphone
          .environment(\.timeZone, .paris)
        Picker("Pendant", selection: $proposal.duration) {
          ForEach(SlotProposal.durations, id: \.self) { Text("\($0) h").tag($0) }
        }
      } header: {
        Text("Quand le technicien peut-il venir ?")
      } footer: {
        Text("Le prix du devis ne change pas.")
      }
      Section {
        Text(proposal.label)
          .fontWeight(.medium)
        if let error = screen.decisionError { FormError(message: error) }
        PrimaryButton("Envoyer au technicien", isRunning: screen.isDeciding) {
          if await screen.decide(.quote(id: quoteID, .propose(proposal))) { dismiss() }
        }
      }
    }
    .scrollContentBackground(.hidden)
    .background(Color(.paper))
    .navigationTitle("Proposer un créneau")
    .navigationBarTitleDisplayMode(.inline)
    .onAppear { screen.clearError() }
  }
}
