import KitchnCore
import SwiftUI

/// Demande d'un lien par e-mail pour choisir un nouveau mot de passe.
struct PasswordResetView: View {
  @State private var form: PasswordResetForm

  init(session: AppSession, email: String) {
    _form = State(initialValue: PasswordResetForm(session: session, email: email))
  }

  var body: some View {
    Group {
      if form.isSent {
        ContentUnavailableView(
          "Consultez votre messagerie",
          systemImage: "envelope",
          description: Text(
            "Si un compte existe avec l'adresse \(form.email), un lien vient de lui être envoyé. Il est valable 30 minutes."
          ))
      } else {
        fields
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color(.paper))
    .navigationTitle("Mot de passe oublié")
    .navigationBarTitleDisplayMode(.inline)
  }

  private var fields: some View {
    Form {
      Section {
        LabeledField("Adresse e-mail") {
          TextField("", text: $form.email)
            .textContentType(.username)
            .keyboardType(.emailAddress)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.send)
            .onSubmit { Task { await form.submit() } }
        }
      }
      Section {
        if let error = form.error { FormError(message: error) }
        PrimaryButton("Recevoir un lien", isRunning: form.isSending) { await form.submit() }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
      }
    }
    .scrollContentBackground(.hidden)
  }
}
