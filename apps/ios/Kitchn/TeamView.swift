import KitchnCore
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Équipe d'une société ou d'un CHR : ses techniciens, chacun avec son compte.
struct TeamView: View {
  @State private var screen: TeamScreen
  @State private var isAdding = false

  init(session: AppSession, organizationID: String) {
    _screen = State(initialValue: TeamScreen(session: session, organizationID: organizationID))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Mon équipe")
      .navigationBarTitleDisplayMode(.inline)
      .task { await screen.refresh() }
      .sheet(isPresented: isShowingSheet) { TeamSheet(screen: screen) }
  }

  /// Une seule feuille : le formulaire y laisse la place aux identifiants du compte créé.
  private var isShowingSheet: Binding<Bool> {
    Binding {
      isAdding || screen.credentials != nil
    } set: { isShown in
      guard !isShown else { return }
      isAdding = false
      screen.credentials = nil
      screen.clearError()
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
    case .loaded(let members):
      List {
        if let error = screen.error, !isAdding { Section { FormError(message: error) } }
        ForEach(members) { TeamMemberSection(screen: screen, member: $0) }
        Section {
          Button("Ajouter un technicien", systemImage: "person.badge.plus") {
            screen.clearError()
            isAdding = true
          }
          .frame(minHeight: 44)
        } footer: {
          Text("Chacun a son compte et reçoit les demandes de sa zone et de ses compétences.")
        }
      }
      .listSectionSpacing(12)
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    }
  }
}

private struct TeamMemberSection: View {
  let screen: TeamScreen
  let member: TeamMember
  @State private var isRemoving = false

  var body: some View {
    Section {
      VStack(alignment: .leading, spacing: 2) {
        Text(member.isOwner ? "\(member.name) · vous" : member.name)
          .font(.headline)
        Text(member.email)
        Text(member.status)
      }
      .font(.subheadline)
      .padding(.vertical, 4)
      .accessibilityElement(children: .combine)
      if member.canRenewPassword {
        Button("Nouveau mot de passe provisoire") {
          Task { await screen.renewPassword(member) }
        }
        .frame(minHeight: 44)
        .disabled(screen.isChanging)
      }
      if member.canRemove {
        Button("Retirer de l'équipe", role: .destructive) { isRemoving = true }
          .frame(minHeight: 44)
          .disabled(screen.isChanging)
          .alert("Retirer \(member.name) ?", isPresented: $isRemoving) {
            Button("Retirer", role: .destructive) {
              Task { await screen.remove(member) }
            }
            Button("Retour", role: .cancel) {}
          } message: {
            Text(
              "Son compte n'aura plus accès à l'équipe ni à ses demandes. Ses missions passées restent dans l'historique."
            )
          }
      }
    }
  }
}

private struct TeamSheet: View {
  let screen: TeamScreen
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Group {
        if let credentials = screen.credentials {
          CredentialsView(credentials: credentials)
        } else {
          NewMemberForm(screen: screen)
        }
      }
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(screen.isChanging)
        }
      }
    }
    // Un geste ne doit pas faire perdre un mot de passe montré une seule fois
    .interactiveDismissDisabled(screen.isChanging || screen.credentials != nil)
  }
}

private struct NewMemberForm: View {
  let screen: TeamScreen
  @State private var firstName = ""
  @State private var lastName = ""
  @State private var email = ""
  @State private var phone = ""

  var body: some View {
    Form {
      Section {
        LabeledField("Prénom") { TextField("Karim", text: $firstName) }
        LabeledField("Nom") { TextField("Benali", text: $lastName) }
        LabeledField("Adresse e-mail") {
          TextField("karim@exemple.fr", text: $email)
            .keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
        }
        LabeledField("Téléphone, facultatif") {
          TextField("06 00 00 00 00", text: $phone)
            .keyboardType(.phonePad)
        }
      } footer: {
        Text("L'adresse e-mail sert d'identifiant ; elle ne peut servir qu'à un seul compte.")
      }
      .autocorrectionDisabled()
      Section {
        if let error = screen.error { FormError(message: error) }
        PrimaryButton("Créer son compte", isRunning: screen.isChanging) {
          _ = await screen.add(
            firstName: firstName, lastName: lastName, email: email, phone: phone)
        }
      }
    }
    .scrollDismissesKeyboard(.interactively)
    .navigationTitle("Nouveau technicien")
  }
}

private struct CredentialsView: View {
  let credentials: Credentials
  @State private var isCopied = false

  var body: some View {
    List {
      Section {
        LabeledContent("E-mail", value: credentials.member.email)
        LabeledContent("Mot de passe") {
          Text(credentials.password)
            .font(.title3.monospaced())
            .foregroundStyle(Color(.ink))
            .privacySensitive()
        }
        Button(isCopied ? "Copié" : "Copier le mot de passe") {
          // Sur cet appareil seulement, et pour quelques minutes
          UIPasteboard.general.setItems(
            [[UTType.utf8PlainText.identifier: credentials.password]],
            options: [.localOnly: true, .expirationDate: Date.now.addingTimeInterval(300)])
          isCopied = true
        }
        .frame(minHeight: 44)
      } header: {
        Text("À transmettre à \(credentials.member.firstName)")
      } footer: {
        Text(
          "Ce mot de passe provisoire ne sera plus affiché. \(credentials.member.firstName) en choisira un autre à sa première connexion."
        )
      }
    }
    .navigationTitle("Identifiants")
  }
}
