import KitchnCore
import SwiftUI

/// Feuille ouverte au-dessus de la mission.
enum MissionSheet: Identifiable {
  case report
  /// Premier devis, nouvelle version ou créneaux, selon le devis en cours
  case form(Quote?)
  case quote(Quote)

  var id: Int {
    switch self {
    case .report: 0
    case .form: 1
    case .quote: 2
    }
  }
}

/// Travail sur place, dans la mission : le rapport, puis le devis et ce qu'il attend du technicien.
struct OnSiteSections: View {
  let screen: MissionScreen
  @Binding var sheet: MissionSheet?
  @State private var isAcceptingSlot = false

  @ViewBuilder var body: some View {
    if let work = screen.work {
      diagnosis(work.diagnosis)
      if let quote = work.quote {
        self.quote(quote)
      } else if work.diagnosis != nil {
        action(
          "Faire le devis",
          note: "Pour terminer la mission sans devis, passez pour le moment par le site."
        ) { sheet = .form(nil) }
      }
    } else if !screen.isWorkUnavailable {
      Section { ProgressView().accessibilityLabel("Chargement") }
    }
    if screen.isWorkUnavailable {
      Section {
        Text("Le rapport et le devis n'ont pas pu être relus.")
        Button("Réessayer", systemImage: "arrow.clockwise") {
          Task { await screen.refresh() }
        }
        .frame(minHeight: 44)
      }
    }
  }

  @ViewBuilder private func diagnosis(_ diagnosis: Diagnosis?) -> some View {
    if let diagnosis {
      Section("Votre rapport") {
        Text(diagnosis.title)
          .fontWeight(.medium)
        Text(diagnosis.findings)
      }
    } else {
      action("Faire mon rapport", note: "Le client le reçoit avant le devis.") { sheet = .report }
    }
  }

  @ViewBuilder private func quote(_ quote: Quote) -> some View {
    Section("Devis") {
      Button {
        sheet = .quote(quote)
      } label: {
        LabeledContent {
          Text(quote.total)
        } label: {
          Text(quote.technicianTitle)
            .foregroundStyle(Color(.ink))
          if let explanation = quote.technicianExplanation { Text(explanation) }
        }
        .frame(minHeight: 44)
      }
      .accessibilityHint("Ouvre le devis")
      if let slot = quote.slot {
        Label(slot, systemImage: "clock")
      }
    }
    if quote.needsTechnician {
      if quote.allows(.revise) {
        action("Faire une nouvelle version") { sheet = .form(quote) }
      } else if quote.allows(.acceptSlot) {
        customerSlot(quote)
      } else {
        action(
          "Proposer mes créneaux", icon: "clock",
          note: quote.hasProposedSlot
            ? "Le créneau du client est passé : proposez les vôtres." : nil
        ) { sheet = .form(quote) }
      }
    } else if quote.isAgreed {
      Section {
        Text("Le démarrage et le compte rendu se font pour le moment sur le site.")
          .foregroundStyle(Color(.inkMuted))
      }
    }
  }

  private func customerSlot(_ quote: Quote) -> some View {
    Section {
      PrimaryButton(
        "Accepter ce créneau", icon: "clock", isRunning: screen.running == .acceptSlot
      ) { isAcceptingSlot = true }
      .alert("Accepter ce créneau ?", isPresented: $isAcceptingSlot) {
        Button("Accepter") { Task { await screen.perform(.acceptSlot) } }
        Button("Retour", role: .cancel) {}
      } message: {
        Text("\(quote.slot ?? ""). Le client est prévenu.")
      }
      Button("Proposer d'autres créneaux") { sheet = .form(quote) }
        .frame(maxWidth: .infinity, minHeight: 44)
        .disabled(screen.running != nil)
    }
  }

  private func action(
    _ title: String, icon: String? = nil, note: String? = nil,
    perform: @escaping @MainActor () -> Void
  ) -> some View {
    Section {
      PrimaryButton(title, icon: icon) { perform() }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
    } footer: {
      if let note { Text(note) }
    }
  }
}
