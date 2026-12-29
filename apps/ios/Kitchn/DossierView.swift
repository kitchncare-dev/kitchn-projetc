import KitchnCore
import SwiftUI

/// Dossier du technicien : son état, ses justificatifs et leur envoi à l'administration.
struct DossierView: View {
  @State private var screen: DossierScreen
  @State private var library: MediaLibrary
  /// Pièce à déposer
  @State private var uploaded: ProofType?

  init(session: AppSession) {
    _screen = State(initialValue: DossierScreen(session: session))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Mon dossier")
      .navigationBarTitleDisplayMode(.inline)
      .task { await screen.refresh() }
      .sheet(item: $uploaded) { ProofForm(screen: screen, type: $0) }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    case .loaded(let content):
      List {
        summary(content.dossier)
        if content.dossier.isTeamMember {
          Section {
            Text(
              "Le responsable de \(content.dossier.company.name) dépose les justificatifs pour toute l'équipe. Vous n'avez rien à fournir."
            )
          }
        } else {
          items("Pièces exigées", content.required, content.dossier)
          submission(content.dossier)
          items("Pièces facultatives", content.optional, content.dossier)
          company(content.dossier.company)
        }
      }
      .listSectionSpacing(16)
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    }
  }

  private func summary(_ dossier: Dossier) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(dossier.title)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        Text(dossier.explanation)
        if let submitted = dossier.submitted {
          Text(submitted)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      .padding(.vertical, 4)
      if let warning = dossier.warning {
        Label(warning, systemImage: "exclamationmark.triangle")
          .foregroundStyle(Color(.danger))
      }
      if let reason = dossier.reason {
        VStack(alignment: .leading, spacing: 4) {
          Text("Message de l'administration")
            .font(.subheadline.weight(.medium))
          Text(reason)
        }
        .accessibilityElement(children: .combine)
      }
      if let error = screen.error, uploaded == nil { FormError(message: error) }
    }
  }

  @ViewBuilder private func items(
    _ title: String, _ items: [DossierScreen.Item], _ dossier: Dossier
  ) -> some View {
    ForEach(items) { item in
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text(item.type.label)
            .font(.headline)
          if item.proofs.isEmpty {
            if let description = item.type.description {
              Text(description)
                .font(.subheadline)
                .foregroundStyle(Color(.inkMuted))
            }
            if item.type.isRequired {
              Text("À déposer")
                .font(.subheadline)
                .foregroundStyle(Color(.danger))
            }
          }
        }
        ForEach(item.proofs) { proof in
          ProofRow(proof: proof, library: library, isBusy: screen.isChanging) {
            await screen.remove(proof)
          }
        }
        if dossier.canUpload, item.needsProof {
          Button(
            item.proofs.isEmpty ? "Déposer" : "Déposer une nouvelle version",
            systemImage: "square.and.arrow.up"
          ) {
            screen.clearError()
            uploaded = item.type
          }
          .frame(minHeight: 44)
          .disabled(screen.isChanging)
          .accessibilityHint(item.type.label)
        }
      } header: {
        if item.id == items.first?.id { Text(title) }
      }
    }
  }

  @ViewBuilder private func submission(_ dossier: Dossier) -> some View {
    if let problem = dossier.companyProblem {
      Section { Label(problem, systemImage: "exclamationmark.circle") }
    }
    if dossier.canSubmit {
      Section {
        PrimaryButton("Envoyer mon dossier", isRunning: screen.isChanging) {
          await screen.submit()
        }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      }
    }
  }

  private func company(_ company: Dossier.Company) -> some View {
    Section {
      LabeledContent("Nom", value: company.name)
      if let siret = company.siret {
        LabeledContent("SIRET", value: siret)
          .monospacedDigit()
      }
      if let address = company.address { LabeledContent("Adresse", value: address) }
    } header: {
      Text("Votre entreprise")
    } footer: {
      Text("Ces informations se modifient sur le site.")
    }
  }
}

private struct ProofRow: View {
  let proof: Proof
  let library: MediaLibrary
  let isBusy: Bool
  let remove: @MainActor () async -> Void
  @State private var isRemoving = false

  var body: some View {
    HStack(spacing: 12) {
      MediaTile(media: proof.media, library: library, side: 56)
      VStack(alignment: .leading, spacing: 2) {
        Text(proof.name)
          .lineLimit(1)
          .truncationMode(.middle)
        Text(proof.detail)
          .font(.subheadline)
          .foregroundStyle(proof.isInvalid ? Color(.danger) : Color(.inkMuted))
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
      if proof.canRemove {
        Button("Retirer \(proof.name)", systemImage: "xmark") { isRemoving = true }
          .labelStyle(.iconOnly)
          .frame(width: 44, height: 44)
          .buttonStyle(.borderless)
          .disabled(isBusy)
          .alert("Retirer ce justificatif ?", isPresented: $isRemoving) {
            Button("Retirer", role: .destructive) { Task { await remove() } }
            Button("Garder", role: .cancel) {}
          } message: {
            Text("Vous pourrez en déposer un autre à la place.")
          }
      }
    }
  }
}

/// Dépôt d'un justificatif : photo ou PDF, et sa date d'expiration. Présenté en feuille.
private struct ProofForm: View {
  let screen: DossierScreen
  let type: ProofType
  @State private var file: UploadedFile?
  @State private var hasExpiry = false
  /// `nil` tant que la personne ne l'a pas choisie : la date du jour ne part pas par oubli
  @State private var expiry: Date?
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section {
          if let file {
            HStack(spacing: 12) {
              PhotoThumbnail(photo: file, side: 56)
              Text(file.isPDF ? "PDF choisi" : "Photo choisie")
                .frame(maxWidth: .infinity, alignment: .leading)
              Button("Changer") { self.file = nil }
                .buttonStyle(.borderless)
                .frame(minHeight: 44)
            }
          } else {
            PhotoPicker(acceptsPDF: true) {
              screen.clearError()
              file = $0
            } refuse: {
              screen.report($0)
            }
          }
        } header: {
          Text(type.label)
        } footer: {
          if let description = type.description { Text(description) }
        }
        Section {
          if !type.needsExpiry {
            Toggle("Il a une date d'expiration", isOn: $hasExpiry)
              .tint(Color.accentColor)
          }
          if type.needsExpiry || hasExpiry {
            if let expiry {
              DatePicker(
                "Expire le",
                selection: Binding {
                  expiry
                } set: {
                  self.expiry = $0
                },
                in: Date.current..., displayedComponents: .date
              )
              .datePickerStyle(.graphical)
            } else {
              Button("Choisir la date d'expiration", systemImage: "calendar") {
                expiry = .current
              }
              .frame(minHeight: 44)
            }
          }
        } footer: {
          if type.needsExpiry { Text("La date inscrite sur le document.") }
        }
        Section {
          if let error = screen.error { FormError(message: error) }
          PrimaryButton("Déposer", isRunning: screen.isChanging) {
            guard let file else { return screen.report("Prenez une photo ou choisissez un PDF.") }
            if hasExpiry, expiry == nil {
              return screen.report("Indiquez la date d'expiration inscrite sur le document.")
            }
            let date = type.needsExpiry || hasExpiry ? expiry : nil
            if await screen.upload(file, as: type, expiresOn: date) { dismiss() }
          }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
        }
      }
      .disabled(screen.isChanging)
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .navigationTitle("Justificatif")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") {
            screen.clearError()
            dismiss()
          }
          .disabled(screen.isChanging)
        }
      }
    }
    .interactiveDismissDisabled(screen.isChanging)
  }
}
