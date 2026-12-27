import KitchnCore
import SwiftUI

/// Connexion. Mêmes champs et mêmes messages que sur le site ; le remplissage automatique propose les identifiants.
struct SignInView: View {
  private enum Field { case email, password }

  private let session: AppSession
  private let notice: String?
  @State private var form: SignInForm
  @FocusState private var focus: Field?

  init(session: AppSession, notice: String?) {
    self.session = session
    self.notice = notice
    _form = State(initialValue: SignInForm(session: session))
  }

  var body: some View {
    NavigationStack {
      Form {
        Section {
          LabeledField("Adresse e-mail") {
            TextField("", text: $form.email)
              .textContentType(.username)
              .keyboardType(.emailAddress)
              .textInputAutocapitalization(.never)
              .autocorrectionDisabled()
              .submitLabel(.next)
              .focused($focus, equals: .email)
              .onSubmit { focus = .password }
          }
          LabeledField("Mot de passe") {
            SecureField("", text: $form.password)
              .textContentType(.password)
              .submitLabel(.go)
              .focused($focus, equals: .password)
              .onSubmit { Task { await form.submit() } }
          }
        } header: {
          header
        }

        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton("Se connecter", isRunning: form.isSending) {
            focus = nil
            await form.submit()
          }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
        }

        Section {
          NavigationLink("Mot de passe oublié") {
            PasswordResetView(session: session, email: form.email)
          }
        }
      }
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .scrollDismissesKeyboard(.interactively)
      .navigationTitle("Connexion")
      .toolbar(.hidden, for: .navigationBar)
    }
  }

  private var header: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Kitchn")
        .font(.largeTitle.bold())
        .foregroundStyle(Color(.ink))
        .accessibilityAddTraits(.isHeader)
      Text(notice ?? "Accédez à vos demandes, missions et devis.")
        .font(.body)
        .foregroundStyle(Color(.inkMuted))
    }
    .textCase(nil)
    .padding(.top, 32)
    .padding(.bottom, 16)
  }
}
