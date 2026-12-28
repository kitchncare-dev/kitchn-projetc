import KitchnCore
import SwiftUI

/// Mission terminée : ce qui a été fait, l'avis du client et les messages.
struct PastMissionView: View {
  private let session: AppSession
  @State private var screen: PastMissionScreen
  @State private var library: MediaLibrary
  @State private var isShowingQuote = false
  @State private var isReportingReview = false

  init(session: AppSession, mission: PastMission) {
    self.session = session
    _screen = State(initialValue: PastMissionScreen(session: session, mission: mission))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    List {
      if screen.isIncomplete {
        WarningRow(
          message: "Une partie n'a pas pu être lue. Tirez l'écran vers le bas pour réessayer.")
      }
      summary
      if let details = screen.details {
        if let received = details.review {
          ReviewSection(title: "Avis du client", review: received.review)
          if let status = received.reportStatus { Section { Text(status) } }
          if received.canReport {
            Section {
              Button("Signaler cet avis") { isReportingReview = true }
                .frame(minHeight: 44)
                .sheet(isPresented: $isReportingReview) {
                  ReportReviewView(reporter: screen) { await screen.reportReview(reason: $0) }
                }
            }
          }
        }
        if let report = details.intervention {
          InterventionReportSection(
            report: report, before: screen.photos(.before), after: screen.photos(.after),
            library: library)
        }
        if let quote = details.quote {
          Section("Devis") {
            Button {
              isShowingQuote = true
            } label: {
              LabeledContent(quote.technicianTitle, value: quote.total)
                .foregroundStyle(Color(.ink))
                .frame(minHeight: 44)
            }
            .accessibilityHint("Ouvre le devis")
            .sheet(isPresented: $isShowingQuote) { TechnicianQuoteView(quote: quote) }
          }
        }
        if let diagnosis = details.diagnosis {
          Section("Votre rapport") {
            Text(diagnosis.title)
              .fontWeight(.medium)
            Text(diagnosis.findings)
          }
        }
      } else {
        Section { ProgressView().accessibilityLabel("Chargement") }
      }
      Section {
        MessagesRow(
          session: session, conversation: screen.conversation,
          counterpart: screen.mission.place.name ?? "Messages", unread: screen.unreadMessages,
          library: library)
      }
      Section("Lieu") {
        VStack(alignment: .leading, spacing: 2) {
          if let name = screen.mission.place.name {
            Text(name)
              .fontWeight(.medium)
          }
          Text(screen.mission.place.address)
        }
        .accessibilityElement(children: .combine)
      }
      Section("Panne décrite par le client") { Text(screen.mission.description) }
    }
    .scrollContentBackground(.hidden)
    .background(Color(.paper))
    .navigationTitle("Mission terminée")
    .navigationBarTitleDisplayMode(.inline)
    .refreshable { await screen.refresh() }
    .task { await screen.refresh() }
  }

  private var summary: some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(screen.mission.equipmentName)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        if let outcome = screen.mission.outcome { Pill(outcome, tone: .neutral) }
        Text(screen.mission.completed)
          .foregroundStyle(Color(.inkMuted))
      }
      .padding(.vertical, 4)
      LabeledContent("Acceptée le", value: screen.mission.accepted)
      if let fee = screen.mission.fee { LabeledContent("Perçu pour le déplacement", value: fee) }
    }
  }
}
