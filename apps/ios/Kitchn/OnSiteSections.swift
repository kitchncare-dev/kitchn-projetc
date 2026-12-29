import KitchnCore
import SwiftUI

/// Feuille ouverte au-dessus de la mission.
enum MissionSheet: Identifiable {
  case report
  /// Premier devis, nouvelle version ou créneaux, selon le devis en cours
  case form(Quote?)
  case quote(Quote)
  case intervention(InterventionReport)

  var id: Int {
    switch self {
    case .report: 0
    case .form: 1
    case .quote: 2
    case .intervention: 3
    }
  }
}

/// Travail sur place, dans la mission : le rapport, le devis, puis l'intervention. L'action du moment est en tête.
struct OnSiteSections: View {
  let screen: MissionScreen
  let tracker: TravelTracker
  let mission: Mission
  let library: MediaLibrary
  @Binding var sheet: MissionSheet?
  @State private var isAcceptingSlot = false
  @State private var isClosing = false

  @ViewBuilder var body: some View {
    if let work = screen.work {
      if let report = work.intervention {
        if report.isOngoing {
          OngoingInterventionSections(screen: screen, report: report, library: library) {
            sheet = .intervention(report)
          }
        }
      } else if work.canStart {
        StartInterventionSection(screen: screen, tracker: tracker, mission: mission)
      }
      diagnosis(work.diagnosis)
      if let quote = work.quote { self.quote(quote) }
      if work.canClose { closing(work) }
    } else if !screen.isWorkUnavailable {
      Section { ProgressView().accessibilityLabel("Chargement") }
    }
    if screen.isWorkUnavailable {
      Section {
        Text("Le rapport, le devis ou l'intervention n'ont pas pu être relus.")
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
          if let explanation = quote.technicianExplanation {
            Text(explanation)
              .foregroundStyle(Color(.inkMuted))
          }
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
    }
  }

  /// Le devis est facultatif : en premier si la cause est trouvée, sinon après la clôture.
  private func closing(_ work: MissionScreen.Work) -> some View {
    let isQuoteFirst = work.quote == nil && work.diagnosis?.isCauseIdentified == true
    return Section {
      if isQuoteFirst {
        PrimaryButton("Faire le devis") { sheet = .form(nil) }
        confirmingClosure(secondaryButton("Clôturer sans devis") { isClosing = true })
      } else {
        confirmingClosure(
          PrimaryButton("Clôturer avec le rapport", isRunning: screen.running == .close) {
            isClosing = true
          })
        if work.quote == nil { secondaryButton("Faire un devis") { sheet = .form(nil) } }
      }
    } header: {
      Text("Suite de la mission")
    } footer: {
      Text(
        work.quote == nil
          ? "Pas de réparation à proposer ? Votre rapport suffit pour clôturer."
          : "Le devis n'a pas abouti : clôturez avec votre rapport.")
    }
  }

  private func confirmingClosure(_ button: some View) -> some View {
    button.alert("Clôturer avec le rapport ?", isPresented: $isClosing) {
      Button("Clôturer") { Task { await screen.perform(.close) } }
      Button("Retour", role: .cancel) {}
    } message: {
      Text("La demande est terminée et le client garde votre rapport.")
    }
  }

  private func secondaryButton(
    _ title: String, action: @escaping @MainActor () -> Void
  ) -> some View {
    Button(title, action: action)
      .frame(maxWidth: .infinity, minHeight: 44)
      .listRowSeparator(.hidden)
      .disabled(screen.running != nil)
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
