import KitchnCore
import SwiftUI

/// Avis reçus par le technicien, avec ses moyennes.
struct ReviewListView: View {
  @State private var list: ReviewList
  @State private var reported: ReviewItem?

  init(session: AppSession) {
    _list = State(initialValue: ReviewList(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Avis reçus")
      .navigationBarTitleDisplayMode(.inline)
      .task { await list.refresh() }
      .sheet(item: $reported) { item in
        ReportReviewView(reporter: list) { await list.report(item, reason: $0) }
      }
  }

  @ViewBuilder private var content: some View {
    switch list.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
    case .loaded(let content) where content.items.isEmpty:
      ContentUnavailableView(
        "Aucun avis pour l'instant", systemImage: "star",
        description: Text(
          "Après chaque intervention terminée, le client a une semaine pour noter votre ponctualité et votre efficacité."
        ))
    case .loaded(let content):
      List {
        if let warning = content.warning { WarningRow(message: warning) }
        Section {
          if let average = content.punctuality {
            LabeledContent("Ponctualité", value: average)
          }
          if let average = content.competence {
            LabeledContent("Efficacité et compétence", value: average)
          }
        } header: {
          Text("Moyennes")
        } footer: {
          Text(content.count)
        }
        .monospacedDigit()
        ForEach(content.items) { review($0) }
        if content.hasMore {
          ProgressView()
            .accessibilityLabel("Chargement de la suite")
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            .task(id: content.items.count) { await list.loadMore() }
        }
      }
      .listSectionSpacing(16)
      .scrollContentBackground(.hidden)
      .refreshable { await list.refresh() }
    }
  }

  private func review(_ item: ReviewItem) -> some View {
    Section {
      ReviewContent(review: item.received.review)
      if let status = item.received.reportStatus {
        Text(status)
          .font(.subheadline)
      }
      if item.received.canReport {
        Button("Signaler cet avis") {
          list.clearReportError()
          reported = item
        }
        .frame(minHeight: 44)
      }
    } footer: {
      Text(item.received.review.signature)
    }
  }
}
