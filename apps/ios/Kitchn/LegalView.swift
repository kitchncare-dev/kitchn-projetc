import KitchnCore
import SwiftUI

/// Nouvelles versions des documents légaux, à accepter avant d'entrer dans son espace.
struct LegalView: View {
  private let session: AppSession
  private let account: Account
  @State private var screen: LegalScreen

  init(session: AppSession, account: Account) {
    self.session = session
    self.account = account
    _screen = State(initialValue: LegalScreen(session: session, account: account))
  }

  var body: some View {
    NavigationStack {
      content
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.paper))
        .navigationTitle("Bienvenue, \(account.user.firstName)")
        .toolbar {
          ToolbarItem(placement: .topBarTrailing) {
            Button("Se déconnecter") {
              Task { await session.signOut() }
            }
          }
        }
    }
    .task { await screen.load() }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await screen.load() }
    case .loaded(let documents):
      List {
        Section {
          ForEach(documents) { LegalDocumentRow(document: $0) }
        } header: {
          Text("Lisez ces documents, puis acceptez-les pour utiliser Kitchn.")
            .font(.body)
            .textCase(nil)
            .foregroundStyle(Color(.inkMuted))
        }
        Section {
          if let error = screen.error { FormError(message: error) }
          PrimaryButton("Accepter", isRunning: screen.isAccepting) { await screen.accept() }
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
        } footer: {
          Text("En touchant « Accepter », vous acceptez ces versions.")
        }
      }
      .scrollContentBackground(.hidden)
    }
  }
}

private struct LegalDocumentRow: View {
  let document: LegalDocument

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(document.title)
        .fontWeight(.medium)
      Text(document.detail)
        .font(.subheadline)
        .foregroundStyle(Color(.inkMuted))
      if let url = document.url {
        Link("Lire le document", destination: url)
          .frame(minHeight: 44)
          .accessibilityHint("Ouvre le navigateur")
      } else {
        Text("Texte bientôt disponible en ligne.")
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
      }
    }
    .padding(.vertical, 4)
  }
}
