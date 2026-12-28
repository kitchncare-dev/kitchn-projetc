import KitchnCore
import PhotosUI
import SwiftUI

/// Une photo, prise sur place ou choisie, réduite avant d'être rendue.
struct PhotoPicker: View {
  let add: @MainActor (UploadedFile) -> Void
  let refuse: @MainActor (String) -> Void
  @State private var picked: PhotosPickerItem?
  @State private var isTakingPhoto = false
  @State private var isPreparing = false

  var body: some View {
    if isPreparing {
      ProgressView("Préparation")
    } else {
      if UIImagePickerController.isSourceTypeAvailable(.camera) {
        Button("Prendre une photo", systemImage: "camera") { isTakingPhoto = true }
          .frame(minHeight: 44)
          .fullScreenCover(isPresented: $isTakingPhoto) {
            Camera { shot in
              isTakingPhoto = false
              guard let shot else { return }
              prepare { await .from(shot, limits: nil) }
            }
            .ignoresSafeArea()
          }
      }
      PhotosPicker(selection: $picked, matching: .images, preferredItemEncoding: .current) {
        Label("Choisir une photo", systemImage: "photo.on.rectangle")
      }
      .frame(minHeight: 44)
      .onChange(of: picked) { _, item in
        guard let item else { return }
        picked = nil
        prepare { await .from(item, limits: nil) }
      }
    }
  }

  private func prepare(_ read: @escaping @MainActor () async -> PreparedMedia) {
    Task {
      isPreparing = true
      defer { isPreparing = false }
      switch await read() {
      case .ready(.photo(let photo), _): add(photo)
      case .ready: break
      case .refused(let reason): refuse(reason)
      }
    }
  }
}
