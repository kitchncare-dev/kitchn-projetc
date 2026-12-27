import KitchnCore
import SwiftUI

/// Premier mot de passe d'une personne ajoutée par sa société (R14).
struct FirstPasswordView: View {
  private let session: AppSession
  private let account: Account
  @State private var form: FirstPasswordForm

  init(session: AppSession, account: Account) {
    self.session = session
    self.account = account
    _form = State(initialValue: FirstPasswordForm(session: session))
  }

  var body: some View {
    NavigationStack {
      Form {
        Section {
          LabeledField("Mot de passe provisoire") {
            SecureField("", text: $form.current)
              .textContentType(.password)
          }
        } header: {
          Text("Choisissez votre mot de passe pour continuer.")
            .font(.body)
            .textCase(nil)
            .foregroundStyle(Color(.inkMuted))
        } footer: {
          Text("Celui que votre responsable vous a transmis.")
            .foregroundStyle(Color(.inkMuted))
        }
        Section {
          LabeledField("Nouveau mot de passe") {
            SecureField("", text: $form.new)
              .textContentType(.newPassword)
          }
          LabeledField("Confirmer le nouveau mot de passe") {
            SecureField("", text: $form.confirmation)
              .textContentType(.newPassword)
          }
        } footer: {
          Text("8 caractères au moins, dont un chiffre, une majuscule et un caractère spécial.")
            .foregroundStyle(Color(.inkMuted))
        }
        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton("Enregistrer", isRunning: form.isSending) { await form.submit() }
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
        }
      }
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .scrollDismissesKeyboard(.interactively)
      .navigationTitle("Bienvenue, \(account.user.firstName)")
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Button("Se déconnecter") {
            Task { await session.signOut() }
          }
        }
      }
    }
  }
}
